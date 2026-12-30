// membro_flow_3.js
// ============================================================================
// FLUXO 3 — ASSINATURAS PREMIUM, BÔNUS E AFILIADOS (SEM PAINEL)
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
const LINKS_FILE = path.join(AUTH_FOLDER, 'produtos_links.json');

const estadosPremium = new Map();
let H = null;

// ============================================================================
// HELPERS
// ============================================================================

function money(c) { return `R$ ${((Number(c) || 0) / 100).toFixed(2).replace('.', ',')}`; }
function valorNumerico(c) { return ((Number(c) || 0) / 100).toFixed(2).replace('.', ','); }

function parseReais(txt) {
  const limpo = String(txt || '').replace(/R\$/gi, '').replace(/\s/g, '').replace(',', '.').trim();
  const n = parseFloat(limpo);
  if (isNaN(n) || n < 0) return null;
  return Math.round(n * 100);
}

function parsePorcentagem(txt) {
  const limpo = String(txt || '').replace('%', '').replace(',', '.').trim();
  const n = parseFloat(limpo);
  if (isNaN(n) || n < 0 || n > 100) return null;
  return n;
}

function btnReply(text, id) {
  const params = JSON.stringify({ display_text: text, id });
  return { type: 'quick_reply', name: 'quick_reply', text, id, buttonParamsJson: params, paramsJson: params };
}

function btnUrl(text, url) {
  const params = JSON.stringify({ display_text: text, url, merchant_url: url });
  return { type: 'cta_url', name: 'cta_url', text, url, buttonParamsJson: params, paramsJson: params };
}

// ============================================================================
// CONFIG PREMIUM
// ============================================================================

const PREMIUM_CONFIG = {
  PRODUTOS: [
    { id: 'netflix', nome: 'NETFLIX PREMIUM', descricao: 'Conta Netflix 4K', preco: 1500, estoque: 10, link: '', imagem: '' },
    { id: 'spotify', nome: 'SPOTIFY PREMIUM', descricao: 'Conta Spotify', preco: 1200, estoque: 10, link: '', imagem: '' },
    { id: 'disney', nome: 'DISNEY+', descricao: 'Conta Disney+', preco: 900, estoque: 10, link: '', imagem: '' },
    { id: 'hbo', nome: 'HBO MAX', descricao: 'Conta HBO Max', preco: 1100, estoque: 10, link: '', imagem: '' },
    { id: 'prime', nome: 'PRIME VIDEO', descricao: 'Conta Prime Video', preco: 800, estoque: 10, link: '', imagem: '' },
    { id: 'youtube', nome: 'YOUTUBE PREMIUM', descricao: 'Conta YouTube Premium', preco: 1000, estoque: 10, link: '', imagem: '' },
  ],

  MSG_LISTA_TITLE: '📁 Ver Serviços',
  MSG_LISTA_BODY:
    `👇 *Clique em Ver Serviços e confira nossas assinaturas premium!* 📺 🎧\n\n` +
    `💎 Qualidade, variedade e preços especiais em um só lugar!`,
  MSG_LISTA_FOOTER: 'DOGUINHA STORE',
  MSG_LISTA_BOTAO: '📁 Ver Serviços',

  MSG_DETALHE: (nome, preco, saldo, estoque) =>
    `🛍️ *SERVIÇO:* ${nome} 🛍️\n\n` +
    `├💸┤ *VALOR:* ${money(preco)}\n` +
    `├💰┤ *SEU SALDO:* ${money(saldo)}\n` +
    `└📦┘ *ESTOQUE:* ${estoque}`,
  MSG_CONFIRMACAO: (nome, preco, saldo) =>
    `🛍️ *CONFIRMAÇÃO DO PEDIDO*\n\n` +
    `📦 Produto: ${nome}\n💰 Valor: ${money(preco)}\n👛 Seu saldo: ${money(saldo)}\n\n` +
    `━━━━━━━━━━━━━━━━━━\nDeseja confirmar a compra?\n\n` +
    `Ao confirmar, o valor será descontado automaticamente da sua carteira.`,
  MSG_COMPRA_SUCESSO: (nome, preco, saldoRestante) =>
    `🎉 *COMPRA REALIZADA COM SUCESSO!*\n\n` +
    `📦 Produto: ${nome}\n💰 Valor pago: ${money(preco)}\n👛 Saldo restante: ${money(saldoRestante)}\n\n` +
    `━━━━━━━━━━━━━━━━━━\n✅ Seu produto está sendo processado para entrega.\n\n` +
    `Obrigado por comprar na DOGUINHA STORE! 🐶`,
  MSG_COMPRA_CANCELADA: `❌ *Compra cancelada com sucesso.*\n\nSeu saldo não foi descontado.`,
  MSG_SALDO_INSUFICIENTE: `⚠️ *Saldo insuficiente!*\n\nVocê não tem saldo suficiente para realizar esta compra. Adicione saldo e tente novamente.`,
  MSG_ESTOQUE_ESGOTADO: `⚠️ *Estoque esgotado!*\n\nEste produto não está mais disponível.`,
  MSG_PEDIR_CODIGO: `📧 *Digite o código que enviei por e-mail para receber seu produto.*\n\nToque no botão abaixo para validar o código.`,
  MSG_CODIGO_INCORRETO: (tentativas) => `❌ *Código incorreto.*\n\nVocê ainda tem ${tentativas} tentativa(s).`,
  MSG_CODIGO_EXPIRADO: `⏰ *Código expirado.*\n\nVamos recomeçar quando quiser.`,
  MSG_EMAIL_CONFIRMADO: (email) => `✅ *E-mail confirmado!*\n\nSua identidade foi validada com sucesso.\nE-mail: ${email}`,
};

function salvarLinksProdutos() {
  try {
    const dir = path.dirname(LINKS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const obj = {};
    for (const p of PREMIUM_CONFIG.PRODUTOS) obj[p.id] = p.link || '';
    fs.writeFileSync(LINKS_FILE, JSON.stringify(obj, null, 2));
  } catch (e) {
    console.warn('[FLOW3] Erro ao salvar links:', e.message);
  }
}

function getProduto(id) {
  return PREMIUM_CONFIG.PRODUTOS.find(p => p.id === id) || null;
}

// ============================================================================
// SINCRONIZAÇÃO E CÁLCULOS (mantidos do conteúdo anterior)
// ============================================================================

function sincronizarComFluxos() {
  const cfg = adminStore.getConfig();
  const f2 = getFlow(2);
  const f5 = getFlow(5);

  if (f2?.PIX_CONFIG && cfg?.pix) {
    if (cfg.pix.chave) f2.PIX_CONFIG.PIX_KEY = cfg.pix.chave;
    if (cfg.pix.nome) f2.PIX_CONFIG.PIX_NOME = cfg.pix.nome;
    if (cfg.pix.cidade) f2.PIX_CONFIG.PIX_CIDADE = cfg.pix.cidade;
    if (Array.isArray(cfg.pix.valoresMenu) && cfg.pix.valoresMenu.length) {
      f2.PIX_CONFIG.VALORES_MENU = cfg.pix.valoresMenu;
    }
    if (typeof cfg.pix.valorMinimo === 'number') f2.PIX_CONFIG.VALOR_MINIMO = cfg.pix.valorMinimo;
    if (typeof cfg.pix.valorMaximo === 'number') f2.PIX_CONFIG.VALOR_MAXIMO = cfg.pix.valorMaximo;
    if (typeof cfg.pix.expiracaoMinutos === 'number') f2.PIX_CONFIG.EXPIRACAO_MINUTOS = cfg.pix.expiracaoMinutos;
  }

  if (f5?.ASSOCIADOS_CONFIG && cfg?.afiliados) {
    if (typeof cfg.afiliados.minConversao === 'number') {
      f5.ASSOCIADOS_CONFIG.MIN_COMISSAO_CONVERSAO = cfg.afiliados.minConversao;
    }
  }
}

function calcularBonusDeposito(valorCentavos) {
  const cfg = adminStore.getConfig();
  if (!cfg.bonus?.depositoAtivo) return 0;
  const pct = Number(cfg.bonus?.depositoPorcentagem || 0);
  if (pct <= 0) return 0;
  return Math.round((Number(valorCentavos) || 0) * (pct / 100));
}

function calcularComissaoAfiliado(valorCentavos) {
  const cfg = adminStore.getConfig();
  if (!cfg.afiliados?.ativo) return 0;
  const pct = Number(cfg.afiliados?.porcentagem || 0);
  if (pct <= 0) return 0;
  return Math.round((Number(valorCentavos) || 0) * (pct / 100));
}

function aplicarBonusRegistro(usuario) {
  try {
    const cfg = adminStore.getConfig();
    if (!cfg.bonus?.registroAtivo) return { aplicado: false, valor: 0, mensagem: '' };
    const valor = Number(cfg.bonus?.registroValor || 0);
    if (valor <= 0) return { aplicado: false, valor: 0, mensagem: '' };
    if (usuario._bonusRegistroAplicado) return { aplicado: false, valor: 0, mensagem: '' };

    usuario.bonus = (usuario.bonus || 0) + valor;
    usuario._bonusRegistroAplicado = true;
    return {
      aplicado: true,
      valor,
      mensagem: cfg.bonus?.mensagemPrimeiroAcesso || '',
    };
  } catch (_) {
    return { aplicado: false, valor: 0, mensagem: '' };
  }
}

// ============================================================================
// TELAS WHATSAPP
// ============================================================================

async function enviarListaPremium(sock, jid, usuario) {
  const loja = adminStore.getConfig()?.loja?.nome || PREMIUM_CONFIG.MSG_LISTA_FOOTER;
  const botoes = PREMIUM_CONFIG.PRODUTOS.map(p =>
    btnReply(`${p.nome} • ${money(p.preco)}`, `premium_comprar_${p.id}`)
  );
  botoes.push(btnReply('🏠 Menu Principal', 'menu_principal'));

  await sock.sendMessage(jid, {
    interactive: {
      body: PREMIUM_CONFIG.MSG_LISTA_BODY,
      footer: loja,
      nativeFlow: { buttons: botoes },
    },
  });
}

async function enviarDetalheProduto(sock, jid, usuario, produto) {
  const loja = adminStore.getConfig()?.loja?.nome || PREMIUM_CONFIG.MSG_LISTA_FOOTER;
  const texto = PREMIUM_CONFIG.MSG_DETALHE(
    produto.nome,
    produto.preco,
    usuario.saldo || 0,
    produto.estoque || 0
  );

  await sock.sendMessage(jid, {
    interactive: {
      body: texto,
      footer: loja,
      nativeFlow: {
        buttons: [
          btnReply('🛒 Comprar', `premium_confirmar_${produto.id}`),
          btnReply('❌ Cancelar', 'premium_cancelar'),
        ],
      },
    },
  });
}

async function confirmarCompra(sock, jid, userJid, usuario, produto) {
  const loja = adminStore.getConfig()?.loja?.nome || PREMIUM_CONFIG.MSG_LISTA_FOOTER;

  if ((produto.estoque || 0) <= 0) {
    return sock.sendMessage(jid, { text: PREMIUM_CONFIG.MSG_ESTOQUE_ESGOTADO });
  }
  if ((usuario.saldo || 0) < produto.preco) {
    return sock.sendMessage(jid, {
      interactive: {
        body: PREMIUM_CONFIG.MSG_SALDO_INSUFICIENTE,
        footer: loja,
        nativeFlow: {
          buttons: [
            btnReply('💸 Adicionar Saldo', 'menu_adicionar_saldo'),
            btnReply('🏠 Menu Principal', 'menu_principal'),
          ],
        },
      },
    });
  }

  usuario.saldo = (usuario.saldo || 0) - produto.preco;
  produto.estoque = Math.max(0, (produto.estoque || 0) - 1);

  if (!Array.isArray(usuario.compras)) usuario.compras = [];
  usuario.compras.push({
    id: produto.id,
    nome: produto.nome,
    preco: produto.preco,
    data: new Date().toISOString(),
    link: produto.link || '',
  });

  // Comissão de afiliado (se houver indicador)
  try {
    const cfg = adminStore.getConfig();
    if (cfg?.afiliados?.ativo && usuario.indicador && usuario.indicador !== usuario.numero) {
      const pct = Number(cfg.afiliados.porcentagem || 0);
      if (pct > 0) {
        const comissao = Math.round(produto.preco * (pct / 100));
        usuario._ultimaComissaoGerada = {
          indicador: usuario.indicador,
          valor: comissao,
          produto: produto.id,
        };
      }
    }
  } catch (_) {}

  const texto = PREMIUM_CONFIG.MSG_COMPRA_SUCESSO(
    produto.nome,
    produto.preco,
    usuario.saldo
  );

  const botoes = [];
  if (produto.link) {
    botoes.push(btnUrl('🔗 Ativar Produto', produto.link));
  }
  botoes.push(btnReply('📋 Minha Conta', 'menu_minha_conta'));
  botoes.push(btnReply('🏠 Menu Principal', 'menu_principal'));

  await sock.sendMessage(jid, {
    interactive: {
      body: texto + (produto.link ? `\n\n🔗 *Link de ativação:* ${produto.link}` : ''),
      footer: loja,
      nativeFlow: { buttons: botoes },
    },
  });
}

async function enviarLinkProduto(sock, jid, produto) {
  const loja = adminStore.getConfig()?.loja?.nome || PREMIUM_CONFIG.MSG_LISTA_FOOTER;
  if (!produto?.link) {
    return sock.sendMessage(jid, { text: '⚠️ Link de ativação ainda não configurado.' });
  }
  await sock.sendMessage(jid, {
    interactive: {
      body: `🔗 *${produto.nome}*\n\nClique abaixo para ativar seu produto.`,
      footer: loja,
      nativeFlow: {
        buttons: [
          btnUrl('🔗 Ativar Produto', produto.link),
          btnReply('🏠 Menu Principal', 'menu_principal'),
        ],
      },
    },
  });
}

// ============================================================================
// HANDLER PRINCIPAL DO FLUXO 3
// ============================================================================

async function processarFluxoPremium(sock, jid, userJid, buttonId, textoRecebido, usuario) {
  try {
    if (buttonId === 'menu_assinaturas') {
      return enviarListaPremium(sock, jid, usuario);
    }

    if (buttonId && buttonId.startsWith('premium_comprar_')) {
      const id = buttonId.replace('premium_comprar_', '');
      const prod = getProduto(id);
      if (!prod) return sock.sendMessage(jid, { text: '⚠️ Produto não encontrado.' });
      return enviarDetalheProduto(sock, jid, usuario, prod);
    }

    if (buttonId && buttonId.startsWith('premium_confirmar_')) {
      const id = buttonId.replace('premium_confirmar_', '');
      const prod = getProduto(id);
      if (!prod) return sock.sendMessage(jid, { text: '⚠️ Produto não encontrado.' });
      return confirmarCompra(sock, jid, userJid, usuario, prod);
    }

    if (buttonId === 'premium_cancelar') {
      return sock.sendMessage(jid, {
        interactive: {
          body: PREMIUM_CONFIG.MSG_COMPRA_CANCELADA,
          footer: adminStore.getConfig()?.loja?.nome || PREMIUM_CONFIG.MSG_LISTA_FOOTER,
          nativeFlow: {
            buttons: [
              btnReply('📁 Assinaturas Premium', 'menu_assinaturas'),
              btnReply('🏠 Menu Principal', 'menu_principal'),
            ],
          },
        },
      });
    }

    if (buttonId && buttonId.startsWith('premium_ativar_')) {
      const id = buttonId.replace('premium_ativar_', '');
      const prod = getProduto(id);
      return enviarLinkProduto(sock, jid, prod);
    }

    if (buttonId && buttonId.startsWith('premium_credenciais_')) {
      const id = buttonId.replace('premium_credenciais_', '');
      const prod = getProduto(id);
      return enviarLinkProduto(sock, jid, prod);
    }

    if (buttonId === 'premium_validar_codigo' || buttonId === 'premium_confirmar_cadastro') {
      const estado = estadosPremium.get(userJid) || {};
      estado.aguardandoCodigo = true;
      estadosPremium.set(userJid, estado);
      return sock.sendMessage(jid, { text: PREMIUM_CONFIG.MSG_PEDIR_CODIGO });
    }

    if (buttonId === 'premium_cancelar_credenciais') {
      const estado = estadosPremium.get(userJid) || {};
      estado.aguardandoCodigo = false;
      estado.aguardandoCampoCredenciais = false;
      estadosPremium.set(userJid, estado);
      return sock.sendMessage(jid, {
        text: '❌ Operação cancelada. Use o menu para continuar.',
      });
    }

    // Texto livre quando aguardando código/credenciais
    const estado = estadosPremium.get(userJid);
    if (!buttonId && textoRecebido &&
        (estado?.aguardandoCampoCredenciais || estado?.aguardandoCodigo)) {
      estado.aguardandoCodigo = false;
      estado.aguardandoCampoCredenciais = false;
      estadosPremium.set(userJid, estado);
      return sock.sendMessage(jid, {
        text: PREMIUM_CONFIG.MSG_EMAIL_CONFIRMADO(textoRecebido),
      });
    }

  } catch (error) {
    console.error('[FLOW3] Erro:', error);
    try {
      await sock.sendMessage(jid, {
        text: '⚠️ Ocorreu um erro ao processar sua solicitação. Tente novamente.',
      });
    } catch (_) {}
  }
}

// ============================================================================
// EXPORTS (compatível com membro_flow_1 e membro_flow_5)
// ============================================================================

Object.assign(module.exports, {
  processarFluxoPremium,
  estadosPremium,
  PREMIUM_CONFIG,
  salvarLinksProdutos,
  sincronizarComFluxos,
  calcularBonusDeposito,
  calcularComissaoAfiliado,
  aplicarBonusRegistro,
});
