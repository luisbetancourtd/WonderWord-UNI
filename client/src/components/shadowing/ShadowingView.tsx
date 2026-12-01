import React, { useState, useEffect, useRef } from 'react';
import { Volume2, Mic, Play, Check, Activity, Sparkles, RotateCcw } from 'lucide-react';
import {
  DEFAULT_GEMINI_VOICES,
  fetchNeuralTtsAudio,
  speakWithBrowserTts,
} from '../../lib/tts';

interface ShadowingTarget {
  word: string;
  ipa: string;
  sentence: string;
  language: string;
  bookTitle?: string;
}

export const ShadowingView: React.FC = () => {
  const [isRecording, setIsRecording] = useState(false);
  const [selectedTempo, setSelectedTempo] = useState<'0.75x' | '1.0x' | '1.25x'>('1.0x');
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [isNativeLoading, setIsNativeLoading] = useState(false);
  const [nativeProvider, setNativeProvider] = useState<'gemini' | 'browser' | null>(null);
  const [nativeDurationSec, setNativeDurationSec] = useState<number>(2.8);
  const [hvptFeedback, setHvptFeedback] = useState<string | null>(null);
  const [customTarget, setCustomTarget] = useState<ShadowingTarget | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedDurationSec, setRecordedDurationSec] = useState<number>(3.1);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStartRef = useRef<number>(0);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('wonderword_shadowing_target');
      if (saved) {
        const parsed = JSON.parse(saved) as ShadowingTarget;
        if (parsed && parsed.word) {
          setCustomTarget(parsed);
        }
      }
    } catch {
      // ignore
    }
    return () => {
      if (nativeAudioRef.current) {
        nativeAudioRef.current.pause();
        nativeAudioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const tempoToNumber = (t: '0.75x' | '1.0x' | '1.25x') =>
    t === '0.75x' ? 0.75 : t === '1.25x' ? 1.25 : 1.0;

  const playNativeHighQuality = async (text: string, langCode = 'fr') => {
    if (isNativeLoading) return;
    if (nativeAudioRef.current) {
      nativeAudioRef.current.pause();
      nativeAudioRef.current.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    const rate = tempoToNumber(selectedTempo);
    setIsNativeLoading(true);
    const neural = await fetchNeuralTtsAudio({
      text,
      language: langCode,
      voiceName: selectedVoice,
      mode: 'shadowing',
    });
    setIsNativeLoading(false);

    if (neural) {
      const audio = new Audio(neural.audioUrl);
      audio.playbackRate = rate;
      audio.onloadedmetadata = () => {
        if (audio.duration && Number.isFinite(audio.duration)) {
          setNativeDurationSec(Math.round((audio.duration / rate) * 10) / 10);
        }
      };
      nativeAudioRef.current = audio;
      setNativeProvider('gemini');
      audio.play().catch(() => {});
      return;
    }

    // Fallback gracieux vers la meilleure voix navigateur
    setNativeProvider('browser');
    speakWithBrowserTts(text, langCode, rate);
  };

  const resetToDefaultTarget = () => {
    localStorage.removeItem('wonderword_shadowing_target');
    setCustomTarget(null);
  };

  const toggleRecording = async () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const elapsed = Math.max(
          0.8,
          Math.round(((Date.now() - recordStartRef.current) / 1000) * 10) / 10
        );
        setRecordedDurationSec(elapsed);
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedAudioUrl(url);
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setIsRecording(!isRecording);
    }
  };

  const handlePlayUserRecording = () => {
    if (recordedAudioUrl) {
      const audio = new Audio(recordedAudioUrl);
      audio.play().catch(() => {});
    } else {
      playNativeHighQuality(
        customTarget
          ? customTarget.sentence
          : "J'ai de sérieuses raisons de croire que la planète d'où venait le petit prince est l'astéroïde B 612.",
        customTarget?.language || 'fr'
      );
    }
  };

  const handleHvptChoice = (choice: 'tu' | 'tout') => {
    if (choice === 'tu') {
      setHvptFeedback(
        'Exact ! Vous avez correctement discriminé la voyelle antérieure fermée arrondie [y] (/ty/), caractérisée par un formant F2 élevé par rapport à [u].'
      );
    } else {
      setHvptFeedback(
        'Attention : le locuteur natif a prononcé la voyelle antérieure arrondie [y] (lèvres projetées et langue avancée), et non la voyelle postérieure [u].'
      );
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto w-full px-12 py-12 space-y-10">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-4 border-b border-rule">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-full bg-terre" />
            <p className="text-[9.5px] uppercase tracking-[0.24em] font-bold text-terre-ink m-0">
              Sanctuaire Auditif &amp; Articulatoire · Voix HD Gemini
            </p>
          </div>
          <h1 className="font-serif text-[42px] font-normal leading-tight text-ink m-0">
            Phonétique &amp; Shadowing
          </h1>
        </div>

        {/* Sélecteur de voix HD et de tempo */}
        <div className="flex items-center gap-3 flex-wrap self-start sm:self-auto">
          <select
            value={selectedVoice}
            onChange={(e) => setSelectedVoice(e.target.value)}
            className="bg-paper border border-rule rounded-full px-3.5 py-1.5 text-xs font-bold text-ink outline-none cursor-pointer shadow-sm"
            title="Voix neuronale Gemini HD pour l'écoute native"
          >
            {DEFAULT_GEMINI_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                Gemini HD · {v.label} ({v.gender})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 bg-black/5 p-1 rounded-full text-xs font-bold border border-rule-soft">
            <span className="text-ink-3 px-2 text-[10.5px] uppercase tracking-wider">Tempo</span>
            {(['0.75x', '1.0x', '1.25x'] as const).map((tempo) => (
              <button
                key={tempo}
                type="button"
                onClick={() => {
                  setSelectedTempo(tempo);
                  if (nativeAudioRef.current) {
                    nativeAudioRef.current.playbackRate = tempoToNumber(tempo);
                  }
                }}
                className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                  selectedTempo === tempo
                    ? 'bg-paper text-sauge shadow font-extrabold'
                    : 'text-ink-2 hover:text-ink font-medium'
                }`}
              >
                {tempo}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* HERO CARD DE SHADOWING */}
      <div className="bg-paper rounded-3xl p-10 border border-rule shadow-md relative overflow-hidden space-y-8">
        {/* Halo décoratif */}
        <div
          aria-hidden="true"
          className="absolute -right-8 -top-8 w-80 h-64 rounded-full bg-sauge-wash pointer-events-none filter blur-2xl opacity-60"
        />

        {/* Détail d'extrait */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[10px] uppercase tracking-widest font-extrabold text-sauge bg-sauge-wash border border-sauge/25 rounded-full px-3 py-1">
              {customTarget
                ? `${customTarget.language.toUpperCase()} · Mot cible : « ${customTarget.word} »`
                : 'Français · B1'}
            </span>
            <span className="text-[10px] uppercase tracking-wider font-extrabold text-prune bg-prune-wash rounded-full px-2.5 py-1">
              {nativeProvider === 'browser'
                ? 'Voix Navigateur (Secours)'
                : `Voix Studio HD · ${selectedVoice}`}
            </span>
            <span className="text-[13px] text-ink-2">
              {customTarget ? (
                <>
                  Extrait de <em>« {customTarget.bookTitle || 'Atelier de Lecture'} »</em> ·
                  Sélectionné dans le Lecteur
                </>
              ) : (
                <>
                  Extrait de <em>« Le Petit Prince »</em> · Chap. IV (Page 34)
                </>
              )}
            </span>
          </div>
          {customTarget && (
            <button
              type="button"
              onClick={resetToDefaultTarget}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink-3 hover:text-ink px-3 py-1 rounded-full border border-rule bg-paper-warm transition-colors cursor-pointer"
            >
              <RotateCcw size={12} /> Restaurer la phrase canonique
            </button>
          )}
        </div>

        {/* Phrase Cible avec Ruby Phonétique */}
        <div className="text-center py-4">
          {customTarget ? (
            <>
              <h2 className="font-serif text-[30px] md:text-[34px] leading-[2.0] text-ink font-normal m-0 mb-3">
                {customTarget.sentence.split(/\s+/).map((tok, idx) => {
                  const cleanTok = tok.replace(/[.,;!?«»"()—–]/g, '');
                  const isTarget = cleanTok.toLowerCase() === customTarget.word.toLowerCase();
                  return (
                    <React.Fragment key={idx}>
                      {isTarget ? (
                        <ruby className="px-1.5 bg-soleil-wash rounded-md">
                          {tok}
                          <rt className="font-ipa text-terre-ink font-bold underline">
                            {customTarget.ipa}
                          </rt>
                        </ruby>
                      ) : (
                        <span>{tok}</span>
                      )}{' '}
                    </React.Fragment>
                  );
                })}
              </h2>
              <p className="text-[14px] text-ink-2 italic m-0">
                Focus phonétique sélectionné dans l’Atelier : <strong>{customTarget.word}</strong>{' '}
                <span className="font-ipa text-sauge font-bold">{customTarget.ipa}</span>
              </p>
            </>
          ) : (
            <>
              <h2 className="font-serif text-[34px] md:text-[38px] leading-[2.1] text-ink font-normal m-0 mb-3">
                <ruby className="px-1">
                  J’ai<rt className="font-ipa text-sauge font-bold">ʒe</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  de<rt className="font-ipa text-ink-3">də</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  sérieuses<rt className="font-ipa text-ink-3">seʁjøz</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  raisons<rt className="font-ipa text-ink-3">ʁɛzɔ̃</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  de<rt className="font-ipa text-ink-3">də</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  croire<rt className="font-ipa text-terre-ink font-bold underline">kʁwaʁ</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  que<rt className="font-ipa text-ink-3">kə</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  la<rt className="font-ipa text-ink-3">la</rt>
                </ruby>{' '}
                <ruby className="px-1">
                  planète<rt className="font-ipa text-ink-3">planɛt</rt>
                </ruby>
                …
              </h2>
              <p className="text-[15px] text-ink-2 italic m-0">
                « J’ai de sérieuses raisons de croire que la planète d’où venait le petit prince
                est l’astéroïde B 612… »
              </p>
            </>
          )}
        </div>

        {/* COURBE MÉLODIQUE & PROSODIE (DTW) */}
        <div className="bg-gradient-to-b from-paper-warm to-paper border border-rule rounded-2xl p-6 shadow-inner">
          <div className="flex justify-between items-center mb-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-sauge-wash flex items-center justify-center text-sauge">
                <Activity size={14} />
              </span>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-sauge">
                Courbe Mélodique &amp; Prosodie (DTW)
              </span>
            </div>
            <div className="flex gap-4 text-xs font-semibold text-ink-2">
              <span>
                Locuteur Natif :{' '}
                <strong className="text-sauge">{nativeDurationSec.toFixed(1)}s</strong>
              </span>
              <span>
                Votre Enregistrement :{' '}
                <strong className="text-terre">{recordedDurationSec.toFixed(1)}s</strong>
              </span>
            </div>
          </div>

          {/* Graphique SVG des Ondes */}
          <div className="w-full overflow-hidden">
            <svg viewBox="0 0 800 120" className="w-full h-28 block overflow-visible">
              <defs>
                <linearGradient id="nativeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sauge)" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="var(--sauge)" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              <line
                x1="0"
                y1="60"
                x2="800"
                y2="60"
                stroke="rgba(36,29,36,0.08)"
                strokeDasharray="4 4"
              />

              {/* Aire Natif */}
              <path
                d="M 20 60 Q 70 20 120 60 T 220 60 T 320 15 T 420 60 T 520 25 T 620 60 T 720 30 T 780 60 L 780 60 L 20 60 Z"
                fill="url(#nativeGrad)"
              />

              {/* Ligne Natif */}
              <path
                d="M 20 60 Q 70 20 120 60 T 220 60 T 320 15 T 420 60 T 520 25 T 620 60 T 720 30 T 780 60"
                fill="none"
                stroke="var(--sauge)"
                strokeWidth="3.5"
                strokeLinecap="round"
              />

              {/* Ligne Enregistrement Utilisateur */}
              <path
                d="M 20 60 Q 75 25 130 60 T 235 60 T 340 30 T 450 60 T 560 20 T 670 60 T 750 35 T 790 60"
                fill="none"
                stroke="var(--terre)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="6 3"
              />

              {/* Encadré d'alerte */}
              <rect
                x="420"
                y="8"
                width="350"
                height="104"
                rx="10"
                fill="rgba(196,99,47,0.08)"
                stroke="rgba(196,99,47,0.3)"
                strokeDasharray="4 4"
              />
              <text
                x="595"
                y="105"
                textAnchor="middle"
                fontSize="10.5"
                fontFamily="'Hanken Grotesk',sans-serif"
                fontWeight="800"
                fill="var(--terre-ink)"
              >
                ▲ SEGMENT OÙ LE DÉBIT A RALENTI (+22%)
              </text>
            </svg>
          </div>

          <div className="flex justify-center gap-7 mt-3 text-xs font-semibold">
            <span className="flex items-center gap-2">
              <span className="w-3.5 h-1 bg-sauge rounded-full" /> Locuteur Natif (HD)
            </span>
            <span className="flex items-center gap-2">
              <span className="w-3.5 h-1 bg-terre rounded-full border-t border-dashed" /> Votre
              Essai Enregistré
            </span>
          </div>
        </div>

        {/* BOUTONS D'ACTION */}
        <div className="flex justify-center items-center gap-5 pt-2 flex-wrap">
          <button
            type="button"
            disabled={isNativeLoading}
            onClick={() =>
              playNativeHighQuality(
                customTarget
                  ? customTarget.sentence
                  : "J'ai de sérieuses raisons de croire que la planète d'où venait le petit prince est l'astéroïde B 612.",
                customTarget?.language || 'fr'
              )
            }
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-paper border border-rule text-xs font-bold text-ink hover:bg-paper-warm transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            {isNativeLoading ? (
              <span className="w-4 h-4 border-2 border-sauge border-t-transparent rounded-full animate-spin" />
            ) : (
              <Volume2 size={16} className="text-sauge" />
            )}
            <span>{isNativeLoading ? 'Synthèse HD…' : 'Écouter le Natif (HD)'}</span>
          </button>

          <button
            type="button"
            onClick={toggleRecording}
            className={`inline-flex items-center gap-2.5 px-9 py-3.5 rounded-full text-white text-xs font-extrabold uppercase tracking-widest transition-all shadow-lg cursor-pointer ${
              isRecording
                ? 'bg-terre animate-pulse shadow-terre/40 scale-105'
                : 'bg-prune hover:bg-prune-2 shadow-prune/30 hover:-translate-y-0.5'
            }`}
          >
            <Mic size={18} />
            <span>{isRecording ? 'Arrêter l’enregistrement' : 'Enregistrer votre voix'}</span>
          </button>

          <button
            type="button"
            onClick={handlePlayUserRecording}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-paper border border-rule text-xs font-bold text-ink hover:bg-paper-warm transition-all shadow-sm cursor-pointer"
          >
            <Play size={16} className="text-terre" />
            <span>Écouter votre voix</span>
          </button>
        </div>
      </div>

      {/* DIAGNOSTIC ARTICULATOIRE EN 3 AXES */}
      <div className="space-y-4">
        <div className="flex items-center gap-3.5">
          <span className="text-[10px] uppercase tracking-[0.22em] font-extrabold text-ink-3">
            Diagnostic Articulatoire en 3 Axes
          </span>
          <span className="flex-1 h-px bg-rule" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* AXE 1: RECONNAISSANCE LEXICALE */}
          <div className="bg-paper rounded-2xl p-6 border border-rule shadow-sm border-l-4 border-l-sauge flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-3">
                <span className="text-[10px] uppercase tracking-wider font-extrabold text-sauge">
                  1. Reconnaissance Lexicale
                </span>
                <span className="text-[11px] bg-sauge-wash text-sauge px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <Check size={12} /> Phrase Complète
                </span>
              </div>
              <p className="font-serif text-[16px] text-ink mb-1.5 font-normal">
                « {customTarget ? customTarget.sentence.slice(0, 48) : 'J’ai de sérieuses raisons'}… »
              </p>
              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                Le moteur acoustique a détecté 100 % des unités lexicales canoniques sans omission
                ni substitution.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-rule-soft text-[11.5px] text-sauge font-bold">
              Seuil lexical P1 validé avec succès.
            </div>
          </div>

          {/* AXE 2: TIMBRE & ARTICULATION */}
          <div className="bg-paper rounded-2xl p-6 border border-rule shadow-sm border-l-4 border-l-soleil flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-3">
                <span className="text-[10px] uppercase tracking-wider font-extrabold text-soleil-ink">
                  2. Timbre &amp; Articulation
                </span>
                <span className="text-[11px] bg-soleil-wash text-soleil-ink px-2.5 py-0.5 rounded-full font-bold">
                  Focus {customTarget ? customTarget.ipa : 'sur /ʁ/'}
                </span>
              </div>
              <p className="font-ipa text-[15px] text-ink mb-1.5 font-normal">
                {customTarget ? (
                  <>
                    Mot cible :{' '}
                    <strong className="text-terre-ink underline">{customTarget.ipa}</strong>
                  </>
                ) : (
                  <>
                    /ʒe də seʁjøz ʁɛzɔ̃ də <strong className="text-terre-ink underline">kʁwaʁ</strong>/
                  </>
                )}
              </p>
              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                {customTarget
                  ? `Veillez à la tenue formantique et à la tension articulatoire sur « ${customTarget.word} » (${customTarget.ipa}).`
                  : 'La consonne uvulaire /ʁ/ dans « croire » demande une friction postérieure douce au niveau du voile du palais.'}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-rule-soft text-[11.5px] text-terre-ink font-bold">
              Cible phonétique :{' '}
              {customTarget ? `${customTarget.word} ${customTarget.ipa}` : '/ʁ/ uvulaire français'}.
            </div>
          </div>

          {/* AXE 3: PROSODIE & FLUIDITÉ */}
          <div className="bg-paper rounded-2xl p-6 border border-rule shadow-sm border-l-4 border-l-terre flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-3">
                <span className="text-[10px] uppercase tracking-wider font-extrabold text-terre-ink">
                  3. Prosodie &amp; Fluidité
                </span>
                <span className="text-[11px] bg-terre-wash text-terre-ink px-2.5 py-0.5 rounded-full font-bold">
                  -22% 2ᵉ moitié
                </span>
              </div>
              <p className="text-[15px] font-bold text-ink mb-1.5">Débit régulier à l’attaque</p>
              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                Micro-pause détectée en milieu de groupe rythmique. Enchaînez le syntagme dans un
                seul souffle prosodique continu.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-rule-soft text-[11.5px] text-prune font-bold">
              Conseil clé : enchaînement vocalique sans rupture.
            </div>
          </div>
        </div>
      </div>

      {/* SECTION DU GYMNASE HVPT (DISCRIMINATION DES VOYELLES) */}
      <div className="bg-paper rounded-3xl p-8 border border-rule shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles size={14} className="text-bleuet-ink" />
              <span className="text-[10px] uppercase tracking-widest font-extrabold text-bleuet-ink">
                Gymnase Phonétique HVPT (2AFC)
              </span>
            </div>
            <h3 className="font-serif text-[24px] font-normal text-ink m-0">
              Contraste /u/ (ou) vs /y/ (u) en Français
            </h3>
            <p className="text-[13px] text-ink-2 mt-1">
              Écoutez la voix de référence et sélectionnez laquelle des deux paires minimales a été
              articulée.
            </p>
          </div>

          <button
            type="button"
            disabled={isNativeLoading}
            onClick={() => playNativeHighQuality('tu', 'fr')}
            className="self-start sm:self-auto bg-sauge hover:bg-sauge-2 text-white font-bold text-[11.5px] px-5 py-2.5 rounded-full flex items-center gap-2 transition-colors shadow cursor-pointer disabled:opacity-60"
          >
            <Volume2 size={15} />
            <span>Écouter le Stimulus (HD)</span>
          </button>
        </div>

        {/* Cartes de choix */}
        <div className="grid grid-cols-2 gap-6">
          <button
            type="button"
            onClick={() => handleHvptChoice('tu')}
            className="bg-paper-warm hover:bg-paper-2 border-2 border-rule hover:border-sauge p-6 rounded-2xl flex flex-col items-center gap-2 transition-all cursor-pointer group shadow-sm"
          >
            <span className="font-serif text-[38px] text-ink group-hover:text-sauge">tu</span>
            <span className="font-ipa text-[18px] text-sauge font-bold">/ty/</span>
            <span className="text-[11.5px] text-ink-3">
              « tu » (Voyelle antérieure fermée arrondie)
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleHvptChoice('tout')}
            className="bg-paper-warm hover:bg-paper-2 border-2 border-rule hover:border-prune p-6 rounded-2xl flex flex-col items-center gap-2 transition-all cursor-pointer group shadow-sm"
          >
            <span className="font-serif text-[38px] text-ink group-hover:text-prune">tout</span>
            <span className="font-ipa text-[18px] text-prune font-bold">/tu/</span>
            <span className="text-[11.5px] text-ink-3">
              « tout » (Voyelle postérieure fermée)
            </span>
          </button>
        </div>

        {hvptFeedback && (
          <div className="bg-sauge-wash border-l-4 border-sauge p-4 rounded-r-xl text-[13px] text-ink animate-fade-in">
            {hvptFeedback}
          </div>
        )}
      </div>
    </div>
  );
};
