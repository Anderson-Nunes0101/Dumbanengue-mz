import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
export const supabase = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;


export const WHATSAPP_ADMIN = '258841905479'; // sem + e sem espaços
export const PRECO_SUBSCRICAO = '75mt / mês';

export function announceText(text) {
  if (!text || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;

  const speakNow = () => {
    const voices = synth.getVoices() || [];

    // Prefer a Portuguese voice and try to pick a female-sounding one when available
    let voice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('pt') && /female|woman|feminine/i.test(v.name));
    if (!voice) voice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('pt'));
    if (!voice) voice = voices.find(v => /female|woman|feminine/i.test(v.name));
    if (!voice) voice = voices[0] || null;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = (voice && voice.lang) ? voice.lang : 'pt-PT';
    if (voice) utterance.voice = voice;

    // Voz mais suave: reduzir velocidade, pitch ligeiramente abaixo do neutro e volume reduzido
    utterance.rate = 0.78; // mais lenta e pausada
    utterance.pitch = 0.95; // tom ligeiramente mais suave
    utterance.volume = 0.8; // reduzir volume para som mais delicado

    synth.cancel();
    synth.speak(utterance);
  };

  // Em alguns navegadores as vozes são carregadas assincronamente
  const voices = synth.getVoices();
  if (!voices || voices.length === 0) {
    synth.onvoiceschanged = () => speakNow();
  } else {
    speakNow();
  }
}

// Tornar alert() falado automaticamente — ao importar este módulo a substituição é aplicada
try {
  const _nativeAlert = window.alert.bind(window);
  window.alert = function (msg) {
    try { announceText(String(msg)); } catch (e) { /* ignore */ }
    return _nativeAlert(msg);
  };
} catch (err) {
  // ambientes sem window ou sem permissões serão ignorados
}
