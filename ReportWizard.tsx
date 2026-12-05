import React, { useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Info,
  LocateFixed,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { LocationPickerMap, type ReverseGeocodeDetails } from '../components/MapsWidget';
import { CategoryIcon, PriorityIndicator } from '../components/StatusVisuals';
import { CATEGORY_DESCRIPTIONS, CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import { apiRequest, compressImageToDataUrl, resolveAssetUrl, uploadImageWithProgress } from '../lib/api';
import type { AuthUser, CategoryId, Complaint, ComplaintPriority, Language } from '../types';
import { CHENNAI_WARDS } from '../types';

function resolveWardFromHint(wardHint?: string | null): string {
  const hint = (wardHint ?? '').trim();
  if (!hint) return '';
  const lower = hint.toLowerCase();
  const matched = CHENNAI_WARDS.find((w) => {
    const baseName = w.split('(')[0].trim().toLowerCase();
    return w.toLowerCase() === lower || baseName === lower || w.toLowerCase().includes(lower) || lower.includes(baseName);
  });
  return matched ?? hint.slice(0, 80);
}

const CATEGORIES: CategoryId[] = [
  'roads',
  'lighting',
  'sanitation',
  'water',
  'drainage',
  'parks',
  'traffic',
  'other',
];

export interface WizardDraft {
  category: CategoryId | '';
  imageUrl: string;
  imagePreviewDataUrl: string;
  imageBase64ForAi: string;
  imageMimeTypeForAi: string;
  title: string;
  description: string;
  reporterName: string;
  latitude: number | null;
  longitude: number | null;
  locationName: string;
  address: string;
  ward: string;
}

export function ReportWizard({
  lang,
  user,
  mapsApiKey,
  draft,
  setDraft,
  onSubmitted,
  onTrackComplaint,
  onNotify,
}: {
  lang: Language;
  user: AuthUser | null;
  mapsApiKey: string;
  draft: WizardDraft;
  setDraft: React.Dispatch<React.SetStateAction<WizardDraft>>;
  onSubmitted: () => void;
  onTrackComplaint: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const t = UI_TEXT[lang].wizard;
  const [step, setStep] = useState<number>(() => {
    try {
      const saved = window.sessionStorage.getItem('civicsense_wizard_step');
      const parsed = saved ? Number.parseInt(saved, 10) : 1;
      return parsed >= 1 && parsed <= 5 ? parsed : 1;
    } catch {
      return 1;
    }
  });
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pendingRetryFile, setPendingRetryFile] = useState<File | null>(null);
  const [uploadMeta, setUploadMeta] = useState<{ sizeBytes: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<{ complaint: Complaint; aiError: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiDraftSuggestion, setAiDraftSuggestion] = useState<{
    recommendedCategory: CategoryId;
    recommendedPriority: ComplaintPriority;
    suggestedDepartment: string;
    summary: string;
    reasoning: string;
  } | null>(null);

  React.useEffect(() => {
    try {
      if (step >= 1 && step <= 5) {
        window.sessionStorage.setItem('civicsense_wizard_step', String(step));
      } else {
        window.sessionStorage.removeItem('civicsense_wizard_step');
      }
    } catch {
      // ignore sessionStorage errors
    }
  }, [step]);

  const validateStep = (currentStep: number): boolean => {
    setErrorMsg('');
    if (currentStep === 1 && !draft.category) {
      setErrorMsg(lang === 'ta' ? 'தயவுசெய்து ஒரு பிரச்சனை வகையைத் தேர்ந்தெடுக்கவும்.' : 'Please select an issue category to continue.');
      return false;
    }
    if (currentStep === 3) {
      if (draft.title.trim().length < 5) {
        setErrorMsg(lang === 'ta' ? 'சுருக்கமான தலைப்பைக் குறைந்தது 5 எழுத்துகளில் உள்ளிடவும்.' : 'Please enter a short summary of at least 5 characters.');
        return false;
      }
      if (draft.description.trim().length < 10) {
        setErrorMsg(lang === 'ta' ? 'பிரச்சனையைக் குறைந்தது 10 எழுத்துகளில் விளக்கவும்.' : 'Please describe the problem in at least 10 characters.');
        return false;
      }
    }
    if (currentStep === 4) {
      if (draft.address.trim().length < 4) {
        setErrorMsg(lang === 'ta' ? 'தெரு முகவரி அல்லது அருகிலுள்ள அடையாளத்தை உள்ளிடவும்.' : 'Please enter a street address or nearby landmark.');
        return false;
      }
    }
    return true;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    setStep((s) => Math.min(5, s + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    setErrorMsg('');
    setStep((s) => Math.max(1, s - 1));
  };

  const processAndUploadFile = async (file: File) => {
    setErrorMsg('');
    setPendingRetryFile(file);
    setUploading(true);
    setUploadProgress(15);

    try {
      const compressed = await compressImageToDataUrl(file);
      setUploadProgress(45);
      const uploaded = await uploadImageWithProgress(
        { uploadBlob: compressed.uploadBlob, filename: compressed.filename },
        (pct) => {
          setUploadProgress(Math.max(45, pct));
        }
      );
      setPendingRetryFile(null);
      setUploadMeta({ sizeBytes: uploaded.sizeBytes });
      setDraft((prev) => ({
        ...prev,
        imageUrl: uploaded.imageUrl,
        imagePreviewDataUrl: compressed.dataUrl,
        imageBase64ForAi: compressed.base64,
        imageMimeTypeForAi: compressed.mimeType,
      }));
      onNotify('success', t.uploadSuccessMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Photo upload failed. Please try again.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setUploading(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processAndUploadFile(file);
  };

  const handleRetryUpload = async () => {
    if (!pendingRetryFile || uploading) return;
    await processAndUploadFile(pendingRetryFile);
  };

  const handleRemovePhoto = () => {
    setAiDraftSuggestion(null);
    setPendingRetryFile(null);
    setUploadMeta(null);
    setErrorMsg('');
    setDraft((prev) => ({
      ...prev,
      imageUrl: '',
      imagePreviewDataUrl: '',
      imageBase64ForAi: '',
      imageMimeTypeForAi: '',
    }));
  };

  const handleAnalyzeDraft = async () => {
    setErrorMsg('');
    setAnalyzingAi(true);
    try {
      const res = await apiRequest<{
        analysis: {
          recommendedCategory: CategoryId;
          recommendedPriority: ComplaintPriority;
          suggestedDepartment: string;
          summary: string;
          reasoning: string;
        };
      }>('/api/ai/classify', {
        method: 'POST',
        body: JSON.stringify({
          title: draft.title.trim(),
          description: draft.description.trim(),
          category: draft.category || 'other',
          ward: draft.ward,
          imageBase64: draft.imageBase64ForAi || undefined,
          imageMimeType: draft.imageMimeTypeForAi || undefined,
        }),
      });
      setAiDraftSuggestion(res.analysis);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to analyze draft.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setAnalyzingAi(false);
    }
  };

  const reverseLookupAddress = async (
    lat: number,
    lng: number,
    details?: ReverseGeocodeDetails
  ) => {
    if (details?.formattedAddress) {
      const nextLocName =
        (details.locationName || '').trim() ||
        details.formattedAddress.split(',')[0]?.trim() ||
        '';
      setDraft((prev) => {
        const nextWard = details.wardHint !== undefined ? resolveWardFromHint(details.wardHint) : prev.ward;
        return {
          ...prev,
          latitude: lat,
          longitude: lng,
          locationName: nextLocName,
          address: details.formattedAddress || prev.address,
          ward: nextWard,
        };
      });
      return;
    }
    try {
      const res = await apiRequest<{
        locationName?: string;
        formattedAddress: string;
        wardHint?: string | null;
      }>(`/api/geocode/reverse?lat=${lat}&lng=${lng}`);
      const nextLocName =
        (res.locationName || '').trim() ||
        res.formattedAddress.split(',')[0]?.trim() ||
        '';
      setDraft((prev) => {
        const nextWard = res.wardHint ? resolveWardFromHint(res.wardHint) : '';
        return {
          ...prev,
          latitude: lat,
          longitude: lng,
          locationName: nextLocName,
          address: res.formattedAddress,
          ward: nextWard,
        };
      });
    } catch {
      setDraft((prev) => ({
        ...prev,
        latitude: lat,
        longitude: lng,
        locationName: prev.locationName || `Pinned Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        address: prev.address || `Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      }));
    }
  };

  const handleUseGps = () => {
    if (!('geolocation' in navigator)) {
      setErrorMsg(lang === 'ta' ? 'உங்கள் உலாவியில் GPS வசதி இல்லை.' : 'GPS is not available in this browser. Please enter the address manually.');
      return;
    }
    setLocating(true);
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        await reverseLookupAddress(lat, lng);
        setLocating(false);
        onNotify('success', lang === 'ta' ? 'உங்கள் GPS இடம் குறிக்கப்பட்டது.' : 'Location captured from GPS.');
      },
      (err) => {
        setLocating(false);
        const msg =
          err.code === 1
            ? lang === 'ta'
              ? 'இட அனுமதி மறுக்கப்பட்டது. கீழே முகவரியை உள்ளிடவும்.'
              : 'Location permission was declined. You can search or type the street address below.'
            : lang === 'ta'
              ? 'GPS சிக்னல் கிடைக்கவில்லை. முகவரியை உள்ளிடவும்.'
              : 'Could not read GPS signal. Please type or pin the address below.';
        setErrorMsg(msg);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async () => {
    if (!validateStep(4)) {
      setStep(4);
      return;
    }
    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await apiRequest<{ complaint: Complaint; aiError: string | null }>('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          category: draft.category,
          title: draft.title.trim(),
          description: draft.description.trim(),
          imageUrl: draft.imageUrl,
          // Only attach inline base64 if image wasn't persisted via /api/uploads/image
          imageBase64ForAi: !draft.imageUrl && draft.imageBase64ForAi ? draft.imageBase64ForAi : undefined,
          imageMimeTypeForAi: !draft.imageUrl && draft.imageMimeTypeForAi ? draft.imageMimeTypeForAi : undefined,
          latitude: draft.latitude,
          longitude: draft.longitude,
          locationName: draft.locationName.trim() || undefined,
          address: draft.address.trim(),
          ward: draft.ward,
          reporterName: user?.name || draft.reporterName.trim() || 'Citizen Reporter',
        }),
      });

      if (!res?.complaint?.id) {
        throw new Error('Complaint confirmation was not received from the database. Please try again.');
      }

      setSubmittedRecord(res);
      setPendingRetryFile(null);
      setUploadMeta(null);
      setDraft({
        category: '',
        imageUrl: '',
        imagePreviewDataUrl: '',
        imageBase64ForAi: '',
        imageMimeTypeForAi: '',
        title: '',
        description: '',
        reporterName: user?.name || '',
        latitude: null,
        longitude: null,
        locationName: '',
        address: '',
        ward: user?.ward || '',
      });
      try {
        window.sessionStorage.removeItem('civicsense_wizard_draft');
        window.sessionStorage.removeItem('civicsense_wizard_step');
      } catch {
        // ignore storage cleanup errors
      }
      setStep(6);
      onSubmitted();
      onNotify('success', `${t.successHeading}: ${res.complaint.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit complaint.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndNew = () => {
    setSubmittedRecord(null);
    setPendingRetryFile(null);
    setUploadMeta(null);
    try {
      window.sessionStorage.removeItem('civicsense_wizard_draft');
      window.sessionStorage.removeItem('civicsense_wizard_step');
    } catch {
      // ignore storage cleanup errors
    }
    setDraft({
      category: '',
      imageUrl: '',
      imagePreviewDataUrl: '',
      imageBase64ForAi: '',
      imageMimeTypeForAi: '',
      title: '',
      description: '',
      reporterName: user?.name || '',
      latitude: null,
      longitude: null,
      locationName: '',
      address: '',
      ward: user?.ward || '',
    });
    setStep(1);
    setAiDraftSuggestion(null);
    setErrorMsg('');
  };

  const copyTrackingId = async () => {
    if (!submittedRecord) return;
    try {
      await navigator.clipboard.writeText(submittedRecord.complaint.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('info', submittedRecord.complaint.id);
    }
  };

  return (
    <div className="max-w-3xl mx-auto pb-12">
      {/* Header & Progress Bar */}
      <div className="mb-8">
        <div className="flex items-center justify-between gap-4 mb-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900">{t.title}</h1>
          <span className="text-xs font-mono tabular-nums font-medium text-violet-800 bg-violet-50 border border-violet-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
            {t.stepLabel} {step} {t.ofLabel} 6
          </span>
        </div>
        <p className="text-sm text-zinc-600 mb-5">{t.subtitle}</p>

        {/* Visual 6-Step Progress Bar */}
        <nav aria-label="Complaint submission steps">
          <div className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden mb-3">
            <div
              className="h-full bg-violet-700 transition-all duration-300"
              style={{ width: `${Math.round((step / 6) * 100)}%` }}
            />
          </div>
          <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
            {t.steps.map((label, index) => {
              const num = index + 1;
              const isDone = step > num || step === 6;
              const isCurrent = step === num;
              return (
                <li
                  key={label}
                  className={`flex items-center gap-1.5 py-1 ${
                    isCurrent
                      ? 'text-violet-800 font-semibold'
                      : isDone
                        ? 'text-emerald-700 font-medium'
                        : 'text-zinc-400'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono tabular-nums shrink-0 ${
                      isCurrent
                        ? 'bg-violet-700 text-white'
                        : isDone
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-zinc-100 text-zinc-500'
                    }`}
                  >
                    {isDone && num < 6 ? <Check className="w-3 h-3" aria-hidden="true" /> : num}
                  </span>
                  <span className="truncate">{label}</span>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {/* Inline Validation Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          <div className="flex items-start gap-3 flex-1">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-medium">{errorMsg}</p>
            </div>
          </div>
          {step === 2 && pendingRetryFile && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => void handleRetryUpload()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg min-h-[36px] shrink-0 disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.retryUploadBtn}</span>
            </button>
          )}
        </div>
      )}

      {/* Main Step Card */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-8 shadow-xs">
        {/* STEP 1: Select Civic Issue */}
        {step === 1 && (
          <div>
            <h2 className="text-xl font-semibold text-zinc-900 mb-1.5">{t.step1Heading}</h2>
            <p className="text-sm text-zinc-600 mb-6">{t.step1Hint}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" role="radiogroup" aria-label={t.step1Heading}>
              {CATEGORIES.map((cat) => {
                const selected = draft.category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setErrorMsg('');
                      setDraft((prev) => ({ ...prev, category: cat }));
                    }}
                    className={`text-left p-4 rounded-xl border transition-all flex items-start gap-3.5 min-h-[76px] ${
                      selected
                        ? 'border-violet-700 bg-violet-50/70 ring-1 ring-violet-700'
                        : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-lg shrink-0 ${
                        selected ? 'bg-violet-700 text-white' : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      <CategoryIcon category={cat} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900">{CATEGORY_LABELS[lang][cat]}</div>
                      <div className="text-xs text-zinc-600 mt-0.5 leading-snug">
                        {CATEGORY_DESCRIPTIONS[lang][cat]}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: Upload Photo */}
        {step === 2 && (
          <div>
            <h2 className="text-xl font-semibold text-zinc-900 mb-1.5">{t.step2Heading}</h2>
            <p className="text-sm text-zinc-600 mb-6">{t.step2Hint}</p>

            {!draft.imageUrl ? (
              <div className="border-2 border-dashed border-zinc-300 rounded-2xl p-6 sm:p-8 text-center bg-zinc-50/70 space-y-4">
                <Camera className="w-10 h-10 text-violet-700 mx-auto" aria-hidden="true" />
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <label
                    htmlFor="issue-photo-upload"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl cursor-pointer transition-colors min-h-[44px]"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>{t.uploadBtn}</span>
                    <input
                      id="issue-photo-upload"
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      onChange={handlePhotoSelect}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>

                  <label
                    htmlFor="issue-camera-capture"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl cursor-pointer transition-colors min-h-[44px]"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>{t.cameraBtn}</span>
                    <input
                      id="issue-camera-capture"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoSelect}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>
                </div>
                <span className="block text-xs text-zinc-500">
                  JPG, JPEG, PNG, WebP · Auto-compressed for mobile &amp; slow networks
                </span>
                {pendingRetryFile && !uploading && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => void handleRetryUpload()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg min-h-[38px]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.retryUploadBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span className="font-medium flex-1">{t.uploadSuccessMsg}</span>
                  {uploadMeta && uploadMeta.sizeBytes > 0 && (
                    <span className="font-mono tabular-nums text-emerald-700">
                      {Math.max(1, Math.round(uploadMeta.sizeBytes / 1024))} KB
                    </span>
                  )}
                </div>

                <div className="rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100">
                  <img
                    src={draft.imagePreviewDataUrl || resolveAssetUrl(draft.imageUrl)}
                    alt={lang === 'ta' ? 'பதிவேற்றப்பட்ட புகார் புகைப்படம்' : 'Preview of uploaded civic issue photo'}
                    className="w-full max-h-80 object-contain bg-zinc-900/5"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="replace-photo-upload"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg cursor-pointer min-h-[42px]"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>{t.replaceBtn}</span>
                    <input
                      id="replace-photo-upload"
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      onChange={handlePhotoSelect}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>
                  <label
                    htmlFor="replace-photo-camera"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer min-h-[42px]"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>{t.cameraBtn}</span>
                    <input
                      id="replace-photo-camera"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoSelect}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg min-h-[42px]"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.removeBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {uploading && (
              <div className="mt-4 space-y-1.5" aria-live="polite">
                <div className="flex items-center justify-between text-xs text-zinc-700">
                  <span>{t.uploadingMsg}</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-violet-700 transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <p className="mt-5 text-xs text-zinc-500 flex items-center gap-2">
              <Info className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
              <span>{t.photoPrivacy}</span>
            </p>
          </div>
        )}

        {/* STEP 3: Describe the Problem */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-zinc-900 mb-1.5">{t.step3Heading}</h2>
              <p className="text-sm text-zinc-600">{t.step3Hint}</p>
            </div>

            <div>
              <label htmlFor="issue-title" className="block text-sm font-medium text-zinc-800 mb-1.5">
                {t.fieldTitle} <span className="text-red-600">*</span>
              </label>
              <input
                id="issue-title"
                type="text"
                maxLength={140}
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder={t.fieldTitlePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700 min-h-[44px]"
              />
              <p className="text-xs text-zinc-400 mt-1 font-mono tabular-nums text-right">
                {draft.title.length}/140
              </p>
            </div>

            <div>
              <label htmlFor="issue-description" className="block text-sm font-medium text-zinc-800 mb-1.5">
                {t.fieldDesc} <span className="text-red-600">*</span>
              </label>
              <textarea
                id="issue-description"
                rows={4}
                maxLength={2000}
                value={draft.description}
                onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                placeholder={t.fieldDescPlaceholder}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700"
              />
              <p className="text-xs text-zinc-400 mt-1 font-mono tabular-nums text-right">
                {draft.description.length}/2000
              </p>
            </div>

            {!user && (
              <div>
                <label htmlFor="reporter-name" className="block text-sm font-medium text-zinc-800 mb-1.5">
                  {t.fieldReporter}
                </label>
                <input
                  id="reporter-name"
                  type="text"
                  maxLength={80}
                  value={draft.reporterName}
                  onChange={(e) => setDraft((p) => ({ ...p, reporterName: e.target.value }))}
                  placeholder={t.fieldReporterPlaceholder}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700 min-h-[44px]"
                />
              </div>
            )}

            {/* Live Gemini Image + NLP Draft Analysis */}
            <div className="pt-2 border-t border-zinc-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={analyzingAi}
                  onClick={() => void handleAnalyzeDraft()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl transition-colors min-h-[40px] disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{analyzingAi ? t.aiAnalyzingBtn : t.aiAnalyzeBtn}</span>
                </button>
              </div>

              {aiDraftSuggestion && (
                <div className="bg-violet-50/60 border border-violet-200 rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-violet-900">{t.aiResultTitle}</span>
                    <PriorityIndicator priority={aiDraftSuggestion.recommendedPriority} lang={lang} />
                  </div>
                  <p className="text-zinc-700 leading-relaxed">{aiDraftSuggestion.summary}</p>
                  <p className="text-zinc-600">{aiDraftSuggestion.reasoning}</p>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-zinc-700">
                      <span className="font-medium">{CATEGORY_LABELS[lang][aiDraftSuggestion.recommendedCategory] || aiDraftSuggestion.recommendedCategory}</span>
                      {' · '}
                      <span>{aiDraftSuggestion.suggestedDepartment}</span>
                    </span>
                    {aiDraftSuggestion.recommendedCategory !== draft.category ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            category: aiDraftSuggestion.recommendedCategory,
                          }));
                          onNotify('success', t.aiAppliedNote);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg"
                      >
                        {t.aiApplyCategory}
                      </button>
                    ) : (
                      <span className="text-emerald-700 font-medium">{t.aiCategoryMatch}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 4: Add Location */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-zinc-900 mb-1.5">{t.step4Heading}</h2>
              <p className="text-sm text-zinc-600">{t.step4Hint}</p>
            </div>

            {/* GPS Privacy Explanation */}
            <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-violet-900 mb-0.5">{t.gpsWhyTitle}</p>
                <p className="text-xs text-zinc-700 leading-relaxed">{t.gpsWhyBody}</p>
              </div>
              <button
                type="button"
                onClick={handleUseGps}
                disabled={locating}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg transition-colors shrink-0 min-h-[44px] disabled:opacity-60 whitespace-nowrap"
              >
                <LocateFixed className="w-4 h-4" aria-hidden="true" />
                <span>{locating ? t.locatingGps : t.useGpsBtn}</span>
              </button>
            </div>

            <LocationPickerMap
              apiKey={mapsApiKey}
              lang={lang}
              latitude={draft.latitude}
              longitude={draft.longitude}
              searchLabel={t.searchPlaceLabel}
              searchPlaceholder={t.searchPlacePlaceholder}
              loadMoreLabel={t.loadMorePlaces}
              loadingMoreLabel={t.loadingMorePlaces}
              placesFoundSuffix={t.placesFoundSuffix}
              onSelectCoordinates={(lat, lng) =>
                setDraft((prev) => ({ ...prev, latitude: lat, longitude: lng }))
              }
              onReverseGeocode={reverseLookupAddress}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="issue-ward" className="block text-sm font-medium text-zinc-800 mb-1.5">
                  {t.fieldWard}
                </label>
                <select
                  id="issue-ward"
                  value={draft.ward}
                  onChange={(e) => setDraft((p) => ({ ...p, ward: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700 min-h-[44px]"
                >
                  <option value="">{t.wardUnspecified}</option>
                  {draft.ward && !(CHENNAI_WARDS as readonly string[]).includes(draft.ward) && (
                    <option value={draft.ward}>{draft.ward}</option>
                  )}
                  {CHENNAI_WARDS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="issue-address" className="block text-sm font-medium text-zinc-800 mb-1.5">
                  {t.fieldAddress} <span className="text-red-600">*</span>
                </label>
                <input
                  id="issue-address"
                  type="text"
                  maxLength={260}
                  value={draft.address}
                  onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                  placeholder={t.fieldAddressPlaceholder}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700 min-h-[44px]"
                />
              </div>
            </div>

            {(draft.locationName || draft.address || (draft.latitude !== null && draft.longitude !== null)) && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs space-y-1.5">
                {draft.locationName && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="font-semibold text-zinc-700">{t.selectedLocationLabel}:</span>
                    <span className="text-zinc-900 font-medium">{draft.locationName}</span>
                  </div>
                )}
                {draft.address && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="font-semibold text-zinc-700">{t.addressLabel}:</span>
                    <span className="text-zinc-700">{draft.address}</span>
                  </div>
                )}
                {draft.latitude !== null && draft.longitude !== null && (
                  <div className="flex flex-wrap items-center gap-4 pt-0.5 font-mono tabular-nums text-zinc-600">
                    <span>
                      <strong className="font-sans font-semibold text-zinc-700">{t.latitudeLabel}:</strong>{' '}
                      {draft.latitude.toFixed(6)}
                    </span>
                    <span>
                      <strong className="font-sans font-semibold text-zinc-700">{t.longitudeLabel}:</strong>{' '}
                      {draft.longitude.toFixed(6)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 5: Review */}
        {step === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-semibold text-zinc-900 mb-1.5">{t.step5Heading}</h2>
              <p className="text-sm text-zinc-600">{t.step5Hint}</p>
            </div>

            <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl overflow-hidden">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-zinc-500 mb-0.5">{t.steps[0]}</div>
                  <div className="text-sm font-semibold text-zinc-900">
                    {draft.category ? CATEGORY_LABELS[lang][draft.category as CategoryId] : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-semibold text-violet-700 hover:underline px-2 py-1"
                >
                  {t.editStep}
                </button>
              </div>

              <div className="p-4 flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-zinc-500 mb-1">{t.steps[1]}</div>
                  {draft.imageUrl ? (
                    <img
                      src={draft.imagePreviewDataUrl || resolveAssetUrl(draft.imageUrl)}
                      alt="Uploaded civic issue"
                      className="w-36 h-24 object-cover rounded-lg border border-zinc-200"
                    />
                  ) : (
                    <p className="text-sm text-zinc-500">No photo attached</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-semibold text-violet-700 hover:underline px-2 py-1"
                >
                  {t.editStep}
                </button>
              </div>

              <div className="p-4 flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-zinc-500 mb-0.5">{t.steps[2]}</div>
                  <div className="text-sm font-semibold text-zinc-900 mb-1">{draft.title}</div>
                  <p className="text-sm text-zinc-600 whitespace-pre-line">{draft.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs font-semibold text-violet-700 hover:underline px-2 py-1"
                >
                  {t.editStep}
                </button>
              </div>

              <div className="p-4 flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-xs text-zinc-500 mb-0.5">{t.steps[3]}</div>
                  {draft.locationName && (
                    <div className="text-sm font-semibold text-zinc-900">
                      {t.selectedLocationLabel}: {draft.locationName}
                    </div>
                  )}
                  {draft.ward && (
                    <div className="text-xs font-medium text-violet-800">{draft.ward}</div>
                  )}
                  <p className="text-sm text-zinc-600">
                    {t.addressLabel}: {draft.address}
                  </p>
                  {draft.latitude !== null && draft.longitude !== null && (
                    <p className="text-xs font-mono tabular-nums text-zinc-500 pt-0.5">
                      {t.latitudeLabel}: {draft.latitude.toFixed(6)} · {t.longitudeLabel}:{' '}
                      {draft.longitude.toFixed(6)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="text-xs font-semibold text-violet-700 hover:underline px-2 py-1"
                >
                  {t.editStep}
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600 leading-relaxed flex items-start gap-2.5">
              <Info className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t.aiNotice}</span>
            </div>
          </div>
        )}

        {/* STEP 6: Submitted Confirmation */}
        {step === 6 && submittedRecord && (
          <div className="text-center py-4 space-y-6">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-zinc-900 mb-2">{t.successHeading}</h2>
              <p className="text-sm text-zinc-600 max-w-md mx-auto">{t.successBody}</p>
            </div>

            <div className="max-w-sm mx-auto bg-violet-50 border border-violet-200 rounded-xl p-5">
              <p className="text-xs font-medium text-violet-800 mb-1">{t.trackingIdLabel}</p>
              <p className="text-2xl font-mono font-bold text-zinc-900 tracking-wide mb-3">
                {submittedRecord.complaint.id}
              </p>
              <button
                type="button"
                onClick={copyTrackingId}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-violet-800 bg-white border border-violet-200 hover:bg-violet-100 rounded-lg transition-colors min-h-[38px]"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copied ? t.copiedId : t.copyId}</span>
              </button>
            </div>

            {submittedRecord.complaint.ai_department && (
              <div className="max-w-md mx-auto text-left bg-zinc-50 border border-zinc-200 rounded-xl p-4 text-xs text-zinc-700 space-y-1">
                <div className="font-semibold text-zinc-900">
                  {lang === 'ta' ? 'ஆரம்ப பகுப்பாய்வு பரிந்துரை' : 'Preliminary AI Triage Note'}
                </div>
                <p>
                  {lang === 'ta' ? 'பரிந்துரைக்கப்பட்ட துறை:' : 'Suggested Division:'}{' '}
                  <span className="font-medium">{submittedRecord.complaint.ai_department}</span>
                </p>
                {submittedRecord.complaint.ai_summary && <p>{submittedRecord.complaint.ai_summary}</p>}
              </div>
            )}

            {submittedRecord.aiError && (
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Automated triage was skipped ({submittedRecord.aiError}); your report is queued directly for officer review.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onTrackComplaint(submittedRecord.complaint.id)}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[44px]"
              >
                {t.trackNow}
              </button>
              <button
                type="button"
                onClick={handleResetAndNew}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors min-h-[44px]"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>{t.submitAnother}</span>
              </button>
            </div>
          </div>
        )}

        {/* Navigation Footer for Steps 1-5 */}
        {step < 6 && (
          <div className="mt-8 pt-6 border-t border-zinc-200 flex items-center justify-between gap-4">
            {step > 1 ? (
              <button
                type="button"
                onClick={goBack}
                disabled={submitting || uploading}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors min-h-[44px]"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>{t.back}</span>
              </button>
            ) : (
              <div />
            )}

            {step < 5 ? (
              <button
                type="button"
                onClick={goNext}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[44px] disabled:opacity-60"
              >
                <span>{t.next}</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors min-h-[44px] disabled:opacity-60"
              >
                <span>{submitting ? t.submitting : t.submit}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
