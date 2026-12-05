import crypto from 'node:crypto';
import { count } from 'drizzle-orm';
import { db } from './index.ts';
import { complaintEvents, complaints, settings, users } from './schema.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function daysAgoIso(daysAgo: number, hourOffset = 9): string {
  const d = new Date(Date.now() - daysAgo * 86400 * 1000);
  d.setHours(hourOffset, 15, 0, 0);
  return d.toISOString();
}

let seedPromise: Promise<void> | null = null;

/**
 * Lazily seeds default settings and labeled demonstration records on the first
 * incoming HTTP request (never executed at module import/startup time).
 */
export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeedOnce().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeedOnce(): Promise<void> {
  try {
    const defaultSettings = [
      { key: 'municipality_name', value: 'Greater Civic Municipal Corporation' },
      { key: 'auto_ai_triage', value: 'true' },
      { key: 'duplicate_radius_meters', value: '450' },
      { key: 'sla_critical_hours', value: '12' },
      { key: 'sla_high_hours', value: '24' },
      { key: 'sla_medium_hours', value: '72' },
      { key: 'sla_low_hours', value: '120' },
      { key: 'show_demo_records', value: 'true' },
    ];

    for (const s of defaultSettings) {
      await db.insert(settings).values(s).onConflictDoNothing({ target: settings.key });
    }

    const existing = await db.select({ total: count() }).from(complaints);
    if ((existing[0]?.total ?? 0) > 0) {
      return;
    }

    const demoCitizenId = 'citizen-demo-priya';
    await db
      .insert(users)
      .values({
        id: demoCitizenId,
        uid: null,
        name: 'Priya Natarajan',
        email: 'priya.natarajan@civicsense.demo',
        phone: '+91 98400 00112',
        ward: 'Anna Nagar (Ward 102)',
        role: 'citizen',
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        preferredLang: 'en',
        createdAt: daysAgoIso(20),
      })
      .onConflictDoNothing({ target: users.id });

    const demoComplaints = [
      {
        id: 'CS-2026-1001',
        userId: demoCitizenId,
        reporterName: 'Priya Natarajan',
        reporterContact: 'priya.natarajan@civicsense.demo',
        category: 'roads',
        title: 'Deep rainwater-filled pothole near Anna Nagar Roundtana bus stop',
        description:
          'A wide pothole along 2nd Avenue near the bus shelter fills with water during rain and forces two-wheelers to swerve into fast traffic.',
        imageUrl: '/src/assets/images/sample_road_pothole_1795967213159.jpg',
        latitude: 13.085,
        longitude: 80.2101,
        address: '2nd Avenue, near Anna Nagar Roundtana, Chennai 600040',
        ward: 'Anna Nagar (Ward 102)',
        status: 'in_progress',
        priority: 'high',
        aiRecommendedPriority: 'high',
        aiSummary: 'Active road surface crater adjacent to high-volume bus stop creating two-wheeler skidding risk.',
        aiDepartment: 'Roads & Bridges Maintenance',
        aiReasoning: 'Proximity to public transit boarding point and waterlogged cavity increases traffic hazard severity.',
        aiConfidence: 0.91,
        aiReviewedByAdmin: 1,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(4, 10),
        updatedAt: daysAgoIso(1, 14),
      },
      {
        id: 'CS-2026-1002',
        userId: null,
        reporterName: 'Karthik Subramanian',
        reporterContact: 'karthik.s@example.org',
        category: 'roads',
        title: 'Broken asphalt crater opposite Anna Nagar East bus bay',
        description:
          'Commuters on 2nd Avenue near Roundtana face a sunken pit filled with muddy water right next to the pedestrian curb.',
        imageUrl: '/src/assets/images/sample_road_pothole_1795967213159.jpg',
        latitude: 13.0856,
        longitude: 80.2108,
        address: '2nd Avenue Eastbound Curb, Anna Nagar, Chennai 600040',
        ward: 'Anna Nagar (Ward 102)',
        status: 'pending',
        priority: 'high',
        aiRecommendedPriority: 'high',
        aiSummary: 'Road cavity reported ~85m from CS-2026-1001 along the same transit corridor.',
        aiDepartment: 'Roads & Bridges Maintenance',
        aiReasoning: 'High spatial and descriptive overlap with active report CS-2026-1001.',
        aiConfidence: 0.88,
        aiReviewedByAdmin: 0,
        duplicateOfId: 'CS-2026-1001',
        duplicateScore: 0.89,
        isDemo: 1,
        createdAt: daysAgoIso(2, 16),
        updatedAt: daysAgoIso(2, 16),
      },
      {
        id: 'CS-2026-1003',
        userId: demoCitizenId,
        reporterName: 'Priya Natarajan',
        reporterContact: 'priya.natarajan@civicsense.demo',
        category: 'lighting',
        title: 'Streetlight pole #42 dark for three consecutive evenings',
        description:
          'The LED fixture at the corner of 4th Cross Street and Besant Avenue does not turn on after sunset, leaving the crosswalk completely dark.',
        imageUrl: '/src/assets/images/sample_streetlight_outage_1795967213500.jpg',
        latitude: 13.0067,
        longitude: 80.2565,
        address: '4th Cross Street & Besant Avenue, Adyar, Chennai 600020',
        ward: 'Adyar (Ward 173)',
        status: 'pending',
        priority: 'medium',
        aiRecommendedPriority: 'high',
        aiSummary: 'Intersection streetlamp outage affecting pedestrian crosswalk visibility after dusk.',
        aiDepartment: 'Electrical & Street Lighting',
        aiReasoning: 'Corner crosswalk darkness poses nighttime pedestrian safety risk; AI suggests High, awaiting officer review.',
        aiConfidence: 0.84,
        aiReviewedByAdmin: 0,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(1, 19),
        updatedAt: daysAgoIso(1, 19),
      },
      {
        id: 'CS-2026-1004',
        userId: null,
        reporterName: 'Meenakshi Sundaram',
        reporterContact: 'meenakshi@example.org',
        category: 'sanitation',
        title: 'Public waste bin overflowing onto footpath near Pondy Bazaar',
        description:
          'Sanitation container has not been cleared since Tuesday morning; waste bags have spilled onto the walking path near shopfronts.',
        imageUrl: '/src/assets/images/sample_waste_overflow_1795967214166.jpg',
        latitude: 13.0418,
        longitude: 80.2341,
        address: 'Sir Thyagaraya Road, Pondy Bazaar, T. Nagar, Chennai 600017',
        ward: 'T. Nagar (Ward 136)',
        status: 'pending',
        priority: 'critical',
        aiRecommendedPriority: 'critical',
        aiSummary: 'Severe solid waste overflow obstructing commercial pedestrian walkway.',
        aiDepartment: 'Solid Waste & Sanitation',
        aiReasoning: 'High-footfall retail corridor with active sanitation hazard and footpath obstruction.',
        aiConfidence: 0.94,
        aiReviewedByAdmin: 0,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(0, 8),
        updatedAt: daysAgoIso(0, 8),
      },
      {
        id: 'CS-2026-1005',
        userId: demoCitizenId,
        reporterName: 'Priya Natarajan',
        reporterContact: 'priya.natarajan@civicsense.demo',
        category: 'water',
        title: 'Clean drinking water leaking from roadside distribution valve',
        description:
          'Steady stream of treated water has been escaping from an underground joint near the kerb since early morning.',
        imageUrl: '/src/assets/images/sample_water_leak_1795967214672.jpg',
        latitude: 13.0339,
        longitude: 80.2676,
        address: 'Luz Church Road, Mylapore, Chennai 600004',
        ward: 'Mylapore (Ward 124)',
        status: 'resolved',
        priority: 'critical',
        aiRecommendedPriority: 'critical',
        aiSummary: 'Active pressurized potable water main leak causing road pooling and supply loss.',
        aiDepartment: 'Metro Water & Supply Board',
        aiReasoning: 'Continuous potable water wastage and sub-base erosion risk.',
        aiConfidence: 0.96,
        aiReviewedByAdmin: 1,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(7, 7),
        updatedAt: daysAgoIso(5, 16),
      },
      {
        id: 'CS-2026-1006',
        userId: null,
        reporterName: 'Aravindh Raj',
        reporterContact: 'aravindh@example.org',
        category: 'drainage',
        title: 'Blocked stormwater grate causing stagnant water outside clinic',
        description:
          'Silt and fallen leaves have sealed the roadside stormwater inlet, causing ankle-deep water accumulation after brief showers.',
        imageUrl: '',
        latitude: 12.9815,
        longitude: 80.218,
        address: '100 Feet Bypass Road, Velachery, Chennai 600042',
        ward: 'Velachery (Ward 178)',
        status: 'in_progress',
        priority: 'high',
        aiRecommendedPriority: 'high',
        aiSummary: 'Clogged stormwater inlet outside healthcare clinic risking localized flooding.',
        aiDepartment: 'Stormwater Drainage Division',
        aiReasoning: 'Access impact on medical facility entrance and mosquito breeding risk.',
        aiConfidence: 0.87,
        aiReviewedByAdmin: 1,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(3, 11),
        updatedAt: daysAgoIso(1, 10),
      },
      {
        id: 'CS-2026-1007',
        userId: null,
        reporterName: 'Lakshmi Narayanan',
        reporterContact: 'lakshmi@example.org',
        category: 'parks',
        title: 'Damaged swing set and broken bench in Children’s Park',
        description:
          'One chain on the playground swing has snapped and a concrete bench edge is chipped near the walking track.',
        imageUrl: '',
        latitude: 12.9249,
        longitude: 80.1,
        address: 'GST Road Park Entrance, Tambaram, Chennai 600045',
        ward: 'Tambaram (Ward 165)',
        status: 'resolved',
        priority: 'medium',
        aiRecommendedPriority: 'medium',
        aiSummary: 'Playground equipment wear requiring mechanical chain replacement.',
        aiDepartment: 'Parks & Urban Forestry',
        aiReasoning: 'Equipment disabled; moderate safety priority for children play zone.',
        aiConfidence: 0.82,
        aiReviewedByAdmin: 1,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(11, 15),
        updatedAt: daysAgoIso(8, 17),
      },
      {
        id: 'CS-2026-1008',
        userId: null,
        reporterName: 'Senthil Kumar',
        reporterContact: 'senthil@example.org',
        category: 'traffic',
        title: 'Pedestrian signal timer stuck on red at school crossing',
        description:
          'The push-button pedestrian crossing indicator near the government higher secondary school is unresponsive during morning rush.',
        imageUrl: '',
        latitude: 13.044,
        longitude: 80.2365,
        address: 'North Usman Road Junction, T. Nagar, Chennai 600017',
        ward: 'T. Nagar (Ward 136)',
        status: 'pending',
        priority: 'critical',
        aiRecommendedPriority: 'critical',
        aiSummary: 'Malfunctioning school-zone pedestrian crossing signal during peak hours.',
        aiDepartment: 'Traffic Engineering Cell',
        aiReasoning: 'Direct pedestrian safety hazard affecting school children at major arterial junction.',
        aiConfidence: 0.95,
        aiReviewedByAdmin: 0,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(0, 7),
        updatedAt: daysAgoIso(0, 7),
      },
      {
        id: 'CS-2026-1009',
        userId: null,
        reporterName: 'Deepa Venkatesh',
        reporterContact: 'deepa.v@example.org',
        category: 'sanitation',
        title: 'Scattered market waste blocking service lane behind Pondy Bazaar',
        description:
          'Overflowing bin near 2nd Cross Pondy Bazaar has spread food packaging across the lane.',
        imageUrl: '/src/assets/images/sample_waste_overflow_1795967214166.jpg',
        latitude: 13.0422,
        longitude: 80.2348,
        address: '2nd Cross Lane, Pondy Bazaar, T. Nagar, Chennai 600017',
        ward: 'T. Nagar (Ward 136)',
        status: 'pending',
        priority: 'high',
        aiRecommendedPriority: 'high',
        aiSummary: 'Sanitation overflow ~90m from CS-2026-1004 in Pondy Bazaar commercial block.',
        aiDepartment: 'Solid Waste & Sanitation',
        aiReasoning: 'Located within 100 meters of active critical waste report CS-2026-1004.',
        aiConfidence: 0.86,
        aiReviewedByAdmin: 0,
        duplicateOfId: 'CS-2026-1004',
        duplicateScore: 0.84,
        isDemo: 1,
        createdAt: daysAgoIso(0, 9),
        updatedAt: daysAgoIso(0, 9),
      },
      {
        id: 'CS-2026-1010',
        userId: null,
        reporterName: 'Nandhini Balasubramanian',
        reporterContact: 'nandhini@example.org',
        category: 'lighting',
        title: 'Flickering pole lamp near Adyar library gate',
        description:
          'Streetlamp flickers continuously and dims out around 8 PM, making cycling unsafe along the lane.',
        imageUrl: '/src/assets/images/sample_streetlight_outage_1795967213500.jpg',
        latitude: 13.0092,
        longitude: 80.2581,
        address: 'Sardar Patel Road Service Lane, Adyar, Chennai 600020',
        ward: 'Adyar (Ward 173)',
        status: 'resolved',
        priority: 'low',
        aiRecommendedPriority: 'low',
        aiSummary: 'Intermittent streetlamp driver fault along residential service lane.',
        aiDepartment: 'Electrical & Street Lighting',
        aiReasoning: 'Single fixture fault with adjacent ambient lighting intact.',
        aiConfidence: 0.8,
        aiReviewedByAdmin: 1,
        duplicateOfId: null,
        duplicateScore: null,
        isDemo: 1,
        createdAt: daysAgoIso(12, 20),
        updatedAt: daysAgoIso(9, 11),
      },
    ];

    for (const c of demoComplaints) {
      await db.insert(complaints).values(c).onConflictDoNothing({ target: complaints.id });

      await db
        .insert(complaintEvents)
        .values({
          id: crypto.randomUUID(),
          complaintId: c.id,
          status: 'pending',
          note: 'Complaint submitted by citizen and logged with tracking ID.',
          actorName: c.reporterName,
          actorRole: 'citizen',
          createdAt: c.createdAt,
        })
        .onConflictDoNothing({ target: complaintEvents.id });

      if (c.status === 'in_progress' || c.status === 'resolved') {
        await db
          .insert(complaintEvents)
          .values({
            id: crypto.randomUUID(),
            complaintId: c.id,
            status: 'in_progress',
            note: `Assigned to ${c.aiDepartment} field crew for inspection and repair.`,
            actorName: 'Municipal Control Desk',
            actorRole: 'admin',
            createdAt: daysAgoIso(
              Math.max(1, Math.floor((Date.now() - Date.parse(c.createdAt)) / 86400000) - 1),
              11
            ),
          })
          .onConflictDoNothing({ target: complaintEvents.id });
      }

      if (c.status === 'resolved') {
        await db
          .insert(complaintEvents)
          .values({
            id: crypto.randomUUID(),
            complaintId: c.id,
            status: 'resolved',
            note: 'Field repair completed and verified by ward supervisor.',
            actorName: 'Ward Inspection Officer',
            actorRole: 'admin',
            createdAt: c.updatedAt,
          })
          .onConflictDoNothing({ target: complaintEvents.id });
      }
    }
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('Unable to initialize database records.', { cause: error });
  }
}
