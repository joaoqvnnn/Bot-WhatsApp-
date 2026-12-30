// membro_flow_2.js
// ============================================================================
// FLUXO 2 — PRODUTOS, ESTOQUE, DEEP LINKS, CARROSSEL, CANAL E ADICIONAR SALDO
// ============================================================================

const fs = require('fs');
const path = require('path');
const adminStore = require('./admin_store');

// Lazy require (evita dependência circular)
const _flowsCache = {};
function getFlow(n) {
  if (!(n in _flowsCache)) {
    try { _flowsCache[n] = require(`./membro_flow_${n}`); }
    catch (_) { _flowsCache[n] = null; }
  }
  return _flowsCache[n];
}

const AUTH_FOLDER = process.env.AUTH_FOLDER || './auth_info_baileys';
const PRODUTOS_FILE = path.join(AUTH_FOLDER, 'produtos.json');
const CARDS_FILE    = path.join(AUTH_FOLDER, 'categorias_deeplink.json');

const estadosAdminP2 = new Map();
const cacheP2 = new Map();
const estadosUsuario = new Map();

let H = null;

// ============================================================================
// HELPERS
// ============================================================================

function money(c) { return `R$ ${((Number(c) || 0) / 100).toFixed(2).replace('.', ',')}`; }
function sock() { return H?.getSock?.() || null; }
function usuariosMap() { return H?.getUsuarios?.() || new Map(); }

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30) || `prod_${Date.now()}`;
}

function lerJson(file, fallback) {
  try { if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { console.warn(`[FLOW2] Erro lendo ${path.basename(file)}:`, e.message); }
  return fallback;
}

function salvarJson(file, obj) {
  try {
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(obj, null, 2));
  } catch (e) { console.warn(`[FLOW2] Erro salvando ${path.basename(file)}:`, e.message); }
}

// ============================================================================
// CONFIG PIX (compatível com membro_flow_5 e painel 3)
// ============================================================================

const PIX_CONFIG = {
  PIX_KEY: process.env.PIX_KEY || '',
  PIX_NOME: process.env.PIX_NOME || 'DOGUINHA STORE',
  PIX_CIDADE: process.env.PIX_CIDADE || 'SAO PAULO',
  VALORES_MENU: [500, 1000, 2000, 5000, 10000],
  VALOR_MINIMO: 500,
  VALOR_MAXIMO: 50000,
  EXPIRACAO_MINUTOS: 5,
  MSG_MENU_PIX: '💸 *MENU DE OPÇÕES DE PIX* 💸\n\nEscolha um dos valores abaixo ou digite outro valor:',
  MSG_GERANDO_PAGAMENTO: '⏳ *Gerando pagamento...*',
  MSG_PAGAMENTO_GERADO: '✅ *Pagamento gerado com sucesso!*',
  MSG_PAGAMENTO_PENDENTE: (id, valor) => `⚠️ *PAGAMENTO PENDENTE!*\n\n🆔 ID: ${id}\n💰 Valor: ${money(valor)}`,
  MSG_PIX_INFO: (id, valor, vencimento, expiracao) =>
    `💰 *ADICIONAR SALDO COM PIX* 💠\n\nChave PIX: *${PIX_CONFIG.PIX_KEY || '(não configurada)'}*\nNome: *${PIX_CONFIG.PIX_NOME}*\n\n🆔 ID: ${id}\n💰 Valor: ${money(valor)}\n⏱️ Expira em: ${expiracao} min\n📅 Vencimento: ${vencimento}`,
  MSG_CODIGO_PRONTO: '📋 *Seu código de pagamento está pronto.*',
  MSG_DIGITAR_VALOR: (min, max) => `💰 *ADICIONAR SALDO*\n\nQual valor deseja recarregar?\n\nInforme um valor entre ${money(min)} e ${money(max)}:`,
  MSG_VALOR_INVALIDO: (min, max) => `⚠️ *Valor inválido.*\n\nDigite um valor entre ${money(min)} e ${money(max)}.`,
  MSG_CANCELADO: '❌ *Operação cancelada com sucesso.*',
  BOTAO_DIGITAR_OUTRO: '✏️ Digitar outro valor',
  BOTAO_MENU_PRINCIPAL: '🏠 Menu Principal',
  BOTAO_MENU_PIX: '💸 Menu PIX',
  BOTAO_COPIAR_PIX: '📋 Copiar código',
  BOTAO_CANCELAR: '❌ Cancelar',
};

function gerarBannerPng() {
  return null;
}

// ============================================================================
// PRODUTOS
// ============================================================================

function obterProdutosBase() {
  const salvos = lerJson(PRODUTOS_FILE, null);
  if (Array.isArray(salvos) && salvos.length) return salvos;

  const f3 = getFlow(3);
  const base = f3?.PREMIUM_CONFIG?.PRODUTOS || [];
  return base.map(p => ({
    id: p.id,
    nome: p.nome,
    descricao: p.descricao || '',
    preco: p.preco || 0,
    estoque: p.estoque || 0,
    link: p.link || '',
    imagem: p.imagem || '',
  }));
}

function salvarProdutosLista(lista) {
  salvarJson(PRODUTOS_FILE, lista);
}

function obterProdutos() { return obterProdutosBase(); }

function getProduto(id) {
  return obterProdutos().find(p => p.id === id) || null;
}

function atualizarProduto(id, patch) {
  const lista = obterProdutos();
  const idx = lista.findIndex(p => p.id === id);
  if (idx < 0) return null;
  lista[idx] = { ...lista[idx], ...patch };
  salvarProdutosLista(lista);
  return lista[idx];
}

function removerProduto(id) {
  const lista = obterProdutos().filter(p => p.id !== id);
  salvarProdutosLista(lista);
  return lista;
}

function aplicarProdutosNoFlow3() {
  const lista = obterProdutos();
  const f3 = getFlow(3);
  if (!f3?.PREMIUM_CONFIG) return;
  f3.PREMIUM_CONFIG.PRODUTOS = lista.map(p => ({
    id: p.id,
    nome: p.nome,
    descricao: p.descricao || '',
    preco: Number(p.preco) || 0,
    estoque: Number(p.estoque) || 0,
    link: p.link || '',
    imagem: p.imagem || '',
  }));
}

// ============================================================================
// CARDS / DEEP LINKS
// ============================================================================

function obterCards() {
  const obj = lerJson(CARDS_FILE, {});
  if (typeof obj !== 'object' || Array.isArray(obj)) return {};
  return obj;
}

function salvarCards(obj) { salvarJson(CARDS_FILE, obj); }

function listarCards(produtoId) {
  const all = obterCards();
  return Array.isArray(all[produtoId]) ? all[produtoId] : [];
}

function adicionarCard(produtoId, card) {
  const all = obterCards();
  if (!Array.isArray(all[produtoId])) all[produtoId] = [];
  all[produtoId].push(card);
  salvarCards(all);
}

function removerCard(produtoId, idx) {
  const all = obterCards();
  if (!Array.isArray(all[produtoId])) return;
  all[produtoId].splice(idx, 1);
  salvarCards(all);
}

// ============================================================================
// ENVIO DE CARD NO WHATSAPP
// ============================================================================

async function enviarCardWhats(sock, jid, card) {
  const params = JSON.stringify({
    display_text: card.botaoTexto || '🔗 Abrir',
    url: card.link,
    merchant_url: card.link,
  });

  if (card.imagem) {
    await sock.sendMessage(jid, {
      image: { url: card.imagem },
      caption: `${card.titulo ? `*${card.titulo}*\n\n` : ''}${card.descricao || ''}`.trim(),
      mimetype: 'image/jpeg',
      footer: adminStore.getConfig()?.loja?.nome || 'DOGUINHA STORE',
      templateButtons: [
        { index: 1, nativeFlowInfo: { name: 'cta_url', paramsJson: params } },
      ],
    });
  } else {
    await sock.sendMessage(jid, {
      interactive: {
        body: `${card.titulo ? `*${card.titulo}*\n\n` : ''}${card.descricao || ''}`.trim(),
        footer: adminStore.getConfig()?.loja?.nome || 'DOGUINHA STORE',
        nativeFlow: {
          buttons: [{
            type: 'cta_url',
            name: 'cta_url',
            text: card.botaoTexto || '🔗 Abrir',
            url: card.link,
            buttonParamsJson: params,
            paramsJson: params,
          }],
        },
      },
    });
  }
}

async function enviarCarrosselParaJid(sock, jid, cards) {
  for (const card of cards) {
    try { await enviarCardWhats(sock, jid, card); }
    catch (e) { console.warn('[FLOW2] Falha enviar card:', e.message); }
  }
}

function listarDestinatarios(modo) {
  const uMap = usuariosMap();
  const lista = [];
  for (const [key, u] of uMap.entries()) {
    if (!u || u.banned) continue;
    if (modo === 'nao_afiliado' && u.indicador) continue;
    const destino = u.chatJid || key;
    if (destino) lista.push({ key, destino, nome: u.nome || '-', numero: u.numero || '-' });
  }
  return lista;
}

// ============================================================================
// BOTÕES
// ============================================================================

function btnReply(text, id) {
  const params = JSON.stringify({ display_text: text, id });
  return { type: 'quick_reply', name: 'quick_reply', text, id, buttonParamsJson: params, paramsJson: params };
}

// ============================================================================
// PROCESSAR FLUXO 2 NO WHATSAPP (Adicionar Saldo / PIX / Cards)
// ============================================================================

async function processarFluxoAdicionarSaldo(sock, jid, userJid, buttonId, textoRecebido, usuarioOuMsgKey) {
  try {
    const loja = adminStore.getConfig()?.loja?.nome || 'DOGUINHA STORE';
    const usuario = (usuarioOuMsgKey && typeof usuarioOuMsgKey === 'object' && ('saldo' in usuarioOuMsgKey || 'nome' in usuarioOuMsgKey))
      ? usuarioOuMsgKey
      : { saldo: 0, nome: 'Usuário' };

    // Atualiza PIX_CONFIG com o adminStore se existir
    const cfg = adminStore.getConfig();
    if (cfg?.pix) {
      if (cfg.pix.chave) PIX_CONFIG.PIX_KEY = cfg.pix.chave;
      if (cfg.pix.nome) PIX_CONFIG.PIX_NOME = cfg.pix.nome;
      if (cfg.pix.cidade) PIX_CONFIG.PIX_CIDADE = cfg.pix.cidade;
      if (Array.isArray(cfg.pix.valoresMenu) && cfg.pix.valoresMenu.length) PIX_CONFIG.VALORES_MENU = cfg.pix.valoresMenu;
      if (typeof cfg.pix.valorMinimo === 'number') PIX_CONFIG.VALOR_MINIMO = cfg.pix.valorMinimo;
      if (typeof cfg.pix.valorMaximo === 'number') PIX_CONFIG.VALOR_MAXIMO = cfg.pix.valorMaximo;
    }

    // Botões principais de saldo/PIX
    if (buttonId === 'menu_adicionar_saldo' || buttonId === 'menu_pix') {
      const valores = PIX_CONFIG.VALORES_MENU || [];
      const botoes = valores.map(v => btnReply(`💵 ${money(v)}`, `pix_val_${v}`));
      botoes.push(btnReply(PIX_CONFIG.BOTAO_DIGITAR_OUTRO, 'pix_digitar_valor'));
      botoes.push(btnReply(PIX_CONFIG.BOTAO_MENU_PRINCIPAL, 'menu_principal'));

      await sock.sendMessage(jid, {
        interactive: {
          body: PIX_CONFIG.MSG_MENU_PIX,
          footer: loja,
          nativeFlow: { buttons: botoes },
        },
      });
      return;
    }

    if (buttonId === 'pix_digitar_valor') {
      const estado = estadosUsuario.get(userJid) || {};
      estado.aguardandoValor = true;
      estadosUsuario.set(userJid, estado);

      const msg = PIX_CONFIG.MSG_DIGITAR_VALOR(PIX_CONFIG.VALOR_MINIMO, PIX_CONFIG.VALOR_MAXIMO);
      await sock.sendMessage(jid, {
        interactive: {
          body: msg,
          footer: loja,
          nativeFlow: {
            buttons: [
              btnReply(PIX_CONFIG.BOTAO_CANCELAR, 'pix_cancelar'),
              btnReply(PIX_CONFIG.BOTAO_MENU_PRINCIPAL, 'menu_principal'),
            ],
          },
        },
      });
      return;
    }

    if (buttonId === 'pix_cancelar') {
      const estado = estadosUsuario.get(userJid) || {};
      estado.aguardandoValor = false;
      estadosUsuario.set(userJid, estado);
      await sock.sendMessage(jid, {
        interactive: {
          body: PIX_CONFIG.MSG_CANCELADO,
          footer: loja,
          nativeFlow: { buttons: [btnReply(PIX_CONFIG.BOTAO_MENU_PRINCIPAL, 'menu_principal')] },
        },
      });
      return;
    }

    if (buttonId && buttonId.startsWith('pix_val_')) {
      const valor = parseInt(buttonId.replace('pix_val_', ''), 10);
      if (valor && valor >= PIX_CONFIG.VALOR_MINIMO && valor <= PIX_CONFIG.VALOR_MAXIMO) {
        const txid = Date.now().toString().slice(-8);
        const venc = new Date(Date.now() + (PIX_CONFIG.EXPIRACAO_MINUTOS * 60000)).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const msg = PIX_CONFIG.MSG_PIX_INFO(txid, valor, venc, PIX_CONFIG.EXPIRACAO_MINUTOS);
        await sock.sendMessage(jid, {
          interactive: {
            body: msg,
            footer: loja,
            nativeFlow: {
              buttons: [
                btnReply(PIX_CONFIG.BOTAO_MENU_PRINCIPAL, 'menu_principal'),
              ],
            },
          },
        });
        return;
      }
    }

    // Se botão for de card/deep link (ex: card_<produto> ou deep_...)
    if (buttonId && (buttonId.startsWith('card_') || buttonId.startsWith('deep_'))) {
      const prodId = buttonId.replace(/^(card_|deep_)/, '');
      const cards = listarCards(prodId);
      if (cards.length) {
        await enviarCarrosselParaJid(sock, jid, cards);
        return;
      }
    }

    // Texto livre aguardando valor
    const estado = estadosUsuario.get(userJid);
    if (!buttonId && textoRecebido && estado?.aguardandoValor) {
      const limpo = String(textoRecebido).replace(/R\$/gi, '').replace(/\s/g, '').replace(',', '.').trim();
      const num = parseFloat(limpo);
      const centavos = Math.round(num * 100);
      if (isNaN(num) || centavos < PIX_CONFIG.VALOR_MINIMO || centavos > PIX_CONFIG.VALOR_MAXIMO) {
        await sock.sendMessage(jid, {
          text: PIX_CONFIG.MSG_VALOR_INVALIDO(PIX_CONFIG.VALOR_MINIMO, PIX_CONFIG.VALOR_MAXIMO),
        });
        return;
      }
      estado.aguardandoValor = false;
      estadosUsuario.set(userJid, estado);
      const txid = Date.now().toString().slice(-8);
      const venc = new Date(Date.now() + (PIX_CONFIG.EXPIRACAO_MINUTOS * 60000)).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const msg = PIX_CONFIG.MSG_PIX_INFO(txid, centavos, venc, PIX_CONFIG.EXPIRACAO_MINUTOS);
      await sock.sendMessage(jid, {
        interactive: {
          body: msg,
          footer: loja,
          nativeFlow: {
            buttons: [btnReply(PIX_CONFIG.BOTAO_MENU_PRINCIPAL, 'menu_principal')],
          },
        },
      });
      return;
    }
  } catch (error) {
    console.error('[FLOW2] Erro:', error);
    try {
      await sock.sendMessage(jid, { text: '⚠️ Ocorreu um erro ao processar sua solicitação. Tente novamente.' });
    } catch (_) {}
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

Object.assign(module.exports, {
  processarFluxoAdicionarSaldo,
  estadosUsuario,
  PIX_CONFIG,
  gerarBannerPng,
  estadosAdminP2,
  cacheP2,
  obterProdutos,
  getProduto,
  atualizarProduto,
  removerProduto,
  salvarProdutosLista,
  aplicarProdutosNoFlow3,
  listarCards,
  adicionarCard,
  removerCard,
  enviarCardWhats,
  enviarCarrosselParaJid,
  listarDestinatarios,
});
