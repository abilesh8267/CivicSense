import React from 'react';
import { Camera, Clock, Cpu, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import type { Language } from '../types';

export function HelpTransparencyPage({
  lang,
  onNavigateReport,
  onNavigateTrack,
}: {
  lang: Language;
  onNavigateReport: () => void;
  onNavigateTrack: () => void;
}) {
  const t = UI_TEXT[lang].help;
  const isTa = lang === 'ta';

  const sections = [
    {
      icon: Lock,
      title: isTa ? 'என்ன தகவல்கள் சேகரிக்கப்படுகின்றன?' : 'What information is collected?',
      body: isTa
        ? 'நீங்கள் அளிக்கும் புகாரின் தலைப்பு, விளக்கம், வகை, புகைப்படம் மற்றும் முகவரி மட்டுமே நகராட்சி பராமரிப்புக்காகப் பதிவு செய்யப்படுகின்றன. உங்கள் மின்னஞ்சல் அல்லது தொலைபேசி எண் பொதுப் பக்கங்களிலோ வரைபடங்களிலோ ஒருபோதும் காட்டப்படாது.'
        : 'We collect only the issue category, short description, street address/coordinates, and any photo you choose to attach. Your email and phone number remain strictly private and are never displayed on public tracking pages or maps.',
    },
    {
      icon: MapPin,
      title: isTa ? 'இட அனுமதி (GPS) ஏன் தேவைப்படுகிறது?' : 'Why is location permission requested?',
      body: isTa
        ? 'நீங்கள் "என் GPS இடத்தைப் பயன்படுத்து" பொத்தானை அழுத்தும்போது மட்டுமே உங்கள் இருப்பிடம் ஒருமுறை பெறப்படும். பின்னணியில் உங்கள் நடமாட்டம் கண்காணிக்கப்படுவதில்லை. விரும்பினால் GPS இல்லாமலேயே முகவரியைத் தட்டச்சு செய்யலாம்.'
        : 'Location is read only once when you tap the GPS button so field repair teams know the exact street corner. CivicSense never tracks your device in the background, and manual address entry is always available.',
    },
    {
      icon: Camera,
      title: isTa ? 'பதிவேற்றப்பட்ட புகைப்படங்கள் எவ்வாறு பயன்படுகின்றன?' : 'How are uploaded images used?',
      body: isTa
        ? 'புகைப்படங்கள் உங்கள் உலாவியிலேயே சுருக்கப்பட்டு பாதுகாப்பான சேமிப்பகத்தில் வைக்கப்படுகின்றன. களப் பொறியாளர்கள் பழுதின் தன்மையை மதிப்பிடவும், ஒரே இடத்திற்கு இரண்டு முறை குழுக்கள் செல்வதைத் தவிர்க்கவும் இவை உதவுகின்றன.'
        : 'Photos are compressed on your device before upload to save mobile data, validated on our server, and used strictly by municipal crews to assess damage and verify repair completion.',
    },
    {
      icon: Cpu,
      title: isTa ? 'AI பரிந்துரைகள் எவ்வாறு உருவாக்கப்படுகின்றன?' : 'How are AI priority suggestions generated?',
      body: isTa
        ? 'புதிய புகார் சமர்ப்பிக்கப்படும்போது, Gemini AI அதன் தலைப்பு, விளக்கம் மற்றும் புகைப்படத்தைப் பார்த்து ஒரு ஆரம்ப முன்னுரிமையையும் (அவசரம்/அதிகம்/நடுத்தரம்/குறைவு) பொருத்தமான துறையையும் பரிந்துரைக்கிறது.'
        : 'When a complaint is submitted, Gemini analyzes the issue summary, description, and optional photo to suggest a preliminary severity level (Critical, High, Medium, or Low) and suggest the responsible municipal division.',
    },
    {
      icon: ShieldCheck,
      title: isTa ? 'மனித அலுவலர்களின் இறுதி முடிவு' : 'Human-in-the-loop officer review',
      body: isTa
        ? 'AI பரிந்துரைகள் எதுவும் இறுதியானவை அல்ல. ஒவ்வொரு முன்னுரிமை பரிந்துரையும் நகராட்சி அலுவலரால் நேரடியாக ஆய்வு செய்யப்பட்டு உறுதிப்படுத்தப்பட்ட பிறகே அல்லது மாற்றப்பட்ட பிறகே கள நடவடிக்கைகள் தொடங்கும்.'
        : 'AI priority suggestions are strictly advisory. Every suggestion is clearly marked as preliminary until a human municipal administrator reviews, approves, or overrides it.',
    },
    {
      icon: Clock,
      title: isTa ? 'எதிர்பார்க்கப்படும் தீர்வு கால அளவுகள்' : 'Target municipal response timeframes',
      body: isTa
        ? 'அவசர பாதுகாப்புப் பிரச்சனைகள்: 12 மணி நேரத்திற்குள் · அதிக முன்னுரிமை: 24 மணி நேரம் · நடுத்தரப் பணிகள்: 3 நாட்கள் · குறைந்த முன்னுரிமை: 5 நாட்கள்.'
        : 'Critical safety hazards: within 12 hours · High priority: 24 hours · Medium maintenance: 72 hours · Low priority: 120 hours.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto pb-12 space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 mb-2">{t.title}</h1>
        <p className="text-sm text-zinc-600">{t.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {sections.map((s) => {
          const Icon = s.icon;
          return (
            <section key={s.title} className="bg-white border border-zinc-200 rounded-2xl p-6">
              <div className="flex items-center gap-2.5 mb-2.5">
                <div className="p-2 rounded-lg bg-violet-50 text-violet-700">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-base font-semibold text-zinc-900">{s.title}</h2>
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed">{s.body}</p>
            </section>
          );
        })}
      </div>

      <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            {isTa ? 'உங்கள் பகுதியில் ஒரு பிரச்சனையைப் பார்த்தீர்களா?' : 'Ready to report an issue or check progress?'}
          </h2>
          <p className="text-sm text-zinc-600 mt-0.5">
            {isTa
              ? 'உங்கள் புகாரை 2 நிமிடங்களில் பதிவு செய்யலாம்.'
              : 'Submit a new complaint in six guided steps or track an existing ID.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onNavigateReport}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[42px]"
          >
            {UI_TEXT[lang].navCitizen.report}
          </button>
          <button
            type="button"
            onClick={onNavigateTrack}
            className="px-4 py-2.5 text-sm font-semibold text-zinc-800 bg-white border border-zinc-300 hover:bg-zinc-100 rounded-xl min-h-[42px]"
          >
            {UI_TEXT[lang].navCitizen.track}
          </button>
        </div>
      </div>
    </div>
  );
}
