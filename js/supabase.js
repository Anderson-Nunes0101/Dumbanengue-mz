import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://xmvxyxikwspkbzpstdrl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_S2X6DJBBgFsnWDBCzelxbg_n5loN3az';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ⚠️ CONSTANTES DE CONTACTO (ajuste)
export const WHATSAPP_ADMIN = '258841905479'; // sem + e sem espaços
export const PRECO_SUBSCRICAO = '50mt / mês';
