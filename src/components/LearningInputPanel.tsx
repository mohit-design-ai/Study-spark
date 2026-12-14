import React, { useEffect, useRef, useState } from 'react';
import { Camera, FileText, Globe, Mic, MicOff, Type as TypeIcon, Upload } from 'lucide-react';
import { getSpeechLocale } from '../lib/speechHelper';
import type { SharedLearningMaterial, SupportedLanguage } from '../types/studySpark';

export type InputTab = 'text' | 'notes' | 'photo' | 'voice';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface Props {
  subjects: string[];
  subject: string;
  onSubjectChange: (s: string) => void;
  topic: string;
  onTopicChange: (t: string) => void;
  notes: string;
  onNotesChange: (n: string) => void;
  imagePreview: string;
  imageBase64: string;
  imageMimeType: string;
  onImageChange: (preview: string, base64: string, mimeType: string) => void;
  useProvidedMaterial: boolean;
  onUseProvidedMaterialChange: (val: boolean) => void;
  inputMode: InputTab;
  onInputModeChange: (mode: InputTab) => void;
  preferredLanguage?: SupportedLanguage;
  onLanguageChange?: (lang: SupportedLanguage) => void;
  sharedMaterial?: SharedLearningMaterial | null;
  onApplySharedMaterial?: () => void;
  compact?: boolean;
}

const LANGUAGES: SupportedLanguage[] = ['English', 'Telugu', 'Hindi'];

export function LearningInputPanel({
  subjects,
  subject,
  onSubjectChange,
  topic,
  onTopicChange,
  notes,
  onNotesChange,
  imagePreview,
  imageBase64,
  onImageChange,
  useProvidedMaterial,
  onUseProvidedMaterialChange,
  inputMode,
  onInputModeChange,
  preferredLanguage = 'English',
  onLanguageChange,
  sharedMaterial,
  onApplySharedMaterial,
  compact = false,
}: Props) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  useEffect(() => {
    return () => {
      stopCamera();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setCameraError('');
    setPhotoError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera preview is not supported in this browser. Use Upload photo or Paste notes instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError('Camera access was blocked or unavailable. Upload a photo file or paste notes instead.');
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1280, video.videoWidth || 800);
    canvas.height = Math.round((canvas.width * (video.videoHeight || 600)) / (video.videoWidth || 800));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    onImageChange(dataUrl, dataUrl.split(',')[1] || '', 'image/jpeg');
    onUseProvidedMaterialChange(true);
    stopCamera();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose an image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 9 * 1024 * 1024) {
      setPhotoError('Photo is larger than 9 MB. Please upload a smaller image or crop it closer to the text.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      onImageChange(result, result.split(',')[1] || '', file.type || 'image/jpeg');
      onUseProvidedMaterialChange(true);
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceRecording = () => {
    setVoiceError('');
    if (!speechSupported) {
      setVoiceError('Voice input is not supported in this browser. Type your topic or paste notes instead.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = getSpeechLocale(preferredLanguage);
    rec.onresult = (event) => {
      const combined: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        combined.push(event.results[i][0].transcript);
      }
      onTopicChange(combined.join(' ').trim());
    };
    rec.onerror = (ev) => {
      setVoiceError(
        ev.error === 'not-allowed'
          ? 'Microphone permission was denied. Allow microphone access or type your topic below.'
          : 'Could not hear clearly—try speaking again or edit the transcript below.'
      );
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setVoiceError('Could not start voice input. You can type your topic or paste notes instead.');
    }
  };

  const hasMaterial = Boolean(notes.trim() || imageBase64);
  const canApplyShared =
    Boolean(sharedMaterial && (sharedMaterial.topic.trim() || sharedMaterial.notes.trim() || sharedMaterial.imageBase64)) &&
    Boolean(onApplySharedMaterial);

  return (
    <div className="space-y-4">
      {/* Subject & Language row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE]" htmlFor="learning-subject-select">
            Subject
          </label>
          <select
            id="learning-subject-select"
            value={subject}
            onChange={(e) => onSubjectChange(e.target.value)}
            className="min-h-[38px] px-3 py-1 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
          >
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value="General">General</option>
          </select>

          {onLanguageChange && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl surface-input">
              <Globe className="w-3.5 h-3.5 text-[#4263EB] dark:text-[#36C5F0] ml-1.5" />
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onLanguageChange(lang)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                    preferredLanguage === lang
                      ? 'bg-[#4263EB] text-white shadow-xs'
                      : 'text-[#525E82] dark:text-[#A4B0D0] hover:text-[#101B3D] dark:hover:text-white'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          )}
        </div>

        {canApplyShared && (
          <button
            type="button"
            onClick={onApplySharedMaterial}
            className="min-h-[34px] px-3 py-1 rounded-xl bg-[#8157F5]/16 hover:bg-[#8157F5]/26 border border-[#8157F5]/30 text-xs font-semibold text-[#4E2BC4] dark:text-[#D7CAFF] whitespace-nowrap shrink-0 transition-colors"
          >
            Use current topic/notes
          </button>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#101B3D]/8 dark:bg-[#0B1228]/70 border border-[#101B3D]/10 dark:border-white/10 rounded-xl">
        {[
          { id: 'text', label: 'Topic / Q', icon: TypeIcon },
          { id: 'notes', label: 'Paste notes', icon: FileText },
          { id: 'photo', label: 'Camera solver', icon: Camera },
          { id: 'voice', label: 'Tell Pip', icon: Mic },
        ].map((m) => {
          const Icon = m.icon;
          const active = inputMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onInputModeChange(m.id as InputTab)}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap active:scale-[0.98] ${
                active
                  ? 'bg-gradient-to-r from-[#4263EB] to-[#8157F5] text-white shadow-sm'
                  : 'text-[#3C4B72] dark:text-[#A8B4D4] hover:text-[#101B3D] dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{m.label}</span>
            </button>
          );
        })}
      </div>

      {inputMode === 'text' && (
        <div>
          <label className="block text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE] mb-1.5">
            Topic, chapter, or doubt ({preferredLanguage})
          </label>
          <textarea
            rows={compact ? 3 : 4}
            value={topic}
            onChange={(e) => onTopicChange(e.target.value)}
            placeholder="e.g. Kirchhoff's Loop Rule, Class 11 Organic Nomenclature, or How does osmosis work?"
            className="w-full px-3.5 py-2.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white placeholder:text-[#6B779A] dark:placeholder:text-[#8E9BBF] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
          />
        </div>
      )}

      {inputMode === 'notes' && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE] mb-1">
              Topic title (optional)
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => onTopicChange(e.target.value)}
              placeholder="e.g. Thermodynamics Chapter 4"
              className="w-full min-h-[40px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white placeholder:text-[#6B779A] dark:placeholder:text-[#8E9BBF] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE] mb-1">
              Paste your study notes
            </label>
            <textarea
              rows={compact ? 5 : 6}
              value={notes}
              onChange={(e) => {
                onNotesChange(e.target.value);
                if (e.target.value.trim()) onUseProvidedMaterialChange(true);
              }}
              placeholder="Paste textbook paragraphs, lecture notes, formulas, or key points here..."
              className="w-full px-3.5 py-2.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white placeholder:text-[#6B779A] dark:placeholder:text-[#8E9BBF] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
            />
          </div>
        </div>
      )}

      {inputMode === 'photo' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={cameraOpen ? stopCamera : openCamera}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#36C5F0]/50 bg-[#36C5F0]/18 hover:bg-[#36C5F0]/28 text-xs font-bold text-[#101B3D] dark:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-4 h-4 text-[#0E7FA8] dark:text-[#36C5F0]" />
              {cameraOpen ? 'Close camera' : 'Open camera'}
            </button>
            <label className="min-h-[44px] px-3 py-2 rounded-xl border border-[#8157F5]/35 bg-[#8157F5]/14 hover:bg-[#8157F5]/24 text-xs font-bold text-[#101B3D] dark:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-[#5D33D1] dark:text-[#C5B3FF]" />
              Upload photo
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>
          </div>

          {cameraError && (
            <p className="text-xs text-[#703C08] dark:text-[#FFE0BD] bg-[#FFAA55]/25 dark:bg-[#FFAA55]/15 border border-[#FFAA55]/60 rounded-xl p-2.5">
              {cameraError}
            </p>
          )}
          {photoError && (
            <p className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl p-2.5">
              {photoError}
            </p>
          )}

          {cameraOpen && (
            <div className="space-y-2">
              <video ref={videoRef} autoPlay playsInline className="w-full rounded-xl bg-black aspect-video object-cover" />
              <button
                type="button"
                onClick={captureCameraFrame}
                className="w-full min-h-[42px] rounded-xl bg-[#36C5F0] hover:bg-[#22B3DF] text-[#101B3D] text-xs font-bold transition-colors"
              >
                Capture textbook or problem photo
              </button>
            </div>
          )}

          {imagePreview && (
            <div className="space-y-2">
              <img
                src={imagePreview}
                alt="Captured study notes, diagram, or question"
                referrerPolicy="no-referrer"
                className="w-full max-h-48 object-contain rounded-xl surface-input"
              />
              <button
                type="button"
                onClick={() => onImageChange('', '', '')}
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold"
              >
                Remove photo
              </button>
            </div>
          )}

          <input
            type="text"
            value={topic}
            onChange={(e) => onTopicChange(e.target.value)}
            placeholder="Optional question about this photo (e.g. Solve question 4 step-by-step)"
            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white placeholder:text-[#6B779A] dark:placeholder:text-[#8E9BBF] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
          />
        </div>
      )}

      {inputMode === 'voice' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={toggleVoiceRecording}
            className={`w-full min-h-[46px] px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
              listening
                ? 'bg-[#FFAA55] text-[#101B3D]'
                : 'bg-[#4263EB] hover:bg-[#3454DB] text-white'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {listening ? `Listening (${preferredLanguage}) — Tap to stop` : `Speak to Pip in ${preferredLanguage}`}
          </button>

          {!speechSupported && (
            <p className="text-xs text-[#703C08] dark:text-[#FFE0BD] bg-[#FFAA55]/25 dark:bg-[#FFAA55]/15 border border-[#FFAA55]/60 rounded-xl p-2.5">
              Browser voice input is not supported here. Type or edit your topic directly below.
            </p>
          )}
          {voiceError && (
            <p className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl p-2.5">
              {voiceError}
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE] mb-1">
              Review &amp; edit transcript before submitting
            </label>
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => onTopicChange(e.target.value)}
              placeholder="Your spoken words appear here so you can fix any misheard terms..."
              className="w-full px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
            />
          </div>
        </div>
      )}

      {/* Material choice when notes or photo are supplied */}
      {hasMaterial && (
        <div className="p-3.5 rounded-xl surface-lavender space-y-2">
          <p className="text-xs font-bold text-[#101B3D] dark:text-white">
            You added {notes.trim() && imageBase64 ? 'notes and a photo' : notes.trim() ? 'notes' : 'a photo'}. How should AI use it?
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onUseProvidedMaterialChange(true)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold text-left transition-all ${
                useProvidedMaterial
                  ? 'bg-[#4263EB] text-white border-transparent shadow-xs'
                  : 'surface-input text-[#3C4B72] dark:text-[#A8B4D4]'
              }`}
            >
              Use my provided material
            </button>
            <button
              type="button"
              onClick={() => onUseProvidedMaterialChange(false)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold text-left transition-all ${
                !useProvidedMaterial
                  ? 'bg-[#4263EB] text-white border-transparent shadow-xs'
                  : 'surface-input text-[#3C4B72] dark:text-[#A8B4D4]'
              }`}
            >
              General topic response only
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
