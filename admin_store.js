// admin_store.js
// ============================================================================
// STORE DE CONFIGURAÇÕES DO ADMIN (mínimo funcional)
// ============================================================================
const fs = require('fs');
const path = require('path');

const AUTH_FOLDER = process.env.AUTH_FOLDER || './auth_info_baileys';
const CONFIG_FILE = path.join(AUTH_FOLDER, 'admin_config.json');

const DEFAULT = {
  loja: {
    nome: 'DOGUINHA STORE',
    manutencao: false,
    mensagemManutencao: '🛠️ Em manutenção. Voltamos em breve.',
    suporteLink: '',
    suporteTipo: 'WhatsApp',
  },
  links: {},
  pix: {
    chave: '',
    nome: '',
    cidade: '',
    valoresMenu: [500, 1000, 2000, 5000],
    valorMinimo: 500,
    valorMaximo: 50000,
    expiracaoMinutos: 2,
    mercadoPagoEmail: '',
    mercadoPagoToken: '',
  },
  bonus: {
    registroAtivo: false,
    registroValor: 0,
    mensagemPrimeiroAcesso: '',
    depositoAtivo: false,
    depositoPorcentagem: 0,
  },
  afiliados: {
    ativo: false,
    porcentagem: 0,
    comissaoTipo: 'venda',
    minConversao: 100,
  },
  mensagens: {},
  botoes: { map: {} },
  notificacoes: {
    canalNotificacoes: '',
  },
};

let config = JSON.parse(JSON.stringify(DEFAULT));

function deepMerge(base, overlay) {
  if (typeof base !== 'object' || base === null) return overlay !== undefined ? overlay : base;
  if (typeof overlay !== 'object' || overlay === null) return base;
  if (Array.isArray(base)) return Array.isArray(overlay) ? overlay : base;
  const out = { ...base };
  for (const k of Object.keys(overlay)) out[k] = deepMerge(base[k], overlay[k]);
  return out;
}

function carregar() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      config = deepMerge(DEFAULT, data || {});
      console.log('[ADMIN_STORE] Config carregada.');
    }
  } catch (e) {
    console.warn('[ADMIN_STORE] Erro ao carregar:', e.message);
  }
}

function salvar() {
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
  } catch (e) {
    console.warn('[ADMIN_STORE] Erro ao salvar:', e.message);
  }
}

function getConfig() {
  return config;
}

function setConfigPath(caminho, valor) {
  const keys = String(caminho).split('.');
  let obj = config;
  for (let i = 0; i < keys.length - 1; i++) {
    if (typeof obj[keys[i]] !== 'object' || obj[keys[i]] === null) obj[keys[i]] = {};
    obj = obj[keys[i]];
  }
  obj[keys[keys.length - 1]] = valor;
  salvar();
}

function isAdminTelegram(id) {
  const owner = process.env.OWNER_TELEGRAM_ID;
  if (!owner || !id) return false;
  return String(id) === String(owner);
}

function registrarUsuario() {
  // no-op
}

carregar();

module.exports = {
  getConfig,
  setConfigPath,
  isAdminTelegram,
  registrarUsuario,
  carregar,
  salvar,
};
