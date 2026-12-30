// membro_flow_4.js
// ============================================================================
// FLUXO 4 — MINHA CONTA, HISTÓRICO DE COMPRAS E BÔNUS (SEM PAINEL)
// ============================================================================

const adminStore = require('./admin_store');

// ============================================================================
// MENSAGENS PADRÃO
// ============================================================================
const DEFAULTS_MSG = {
  f4_minha_conta:
    `📋 *SUA CONTA*\n━━━━━━━━━━━━━━\n` +
    `👤 Nome: {nome}\n` +
    `🆔 Telegram ID: {telegramId}\n` +
    `📱 Número: {numero}\n\n` +
    `📢 Indicador: {indicador}\n` +
    `🏷 Cargo: {cargo}\n` +
    `💰 Saldo: R$ {saldo}\n` +
    `💎 Bônus: R$ {bonus}`,
  f4_historico_caption: `🛍️ *Histórico de Compras*\n\nSegue em anexo o PDF com todas as suas compras e credenciais.`,
  f4_historico_vazio: `🛍️ *Histórico de Compras*\n\nVocê ainda não realizou nenhuma compra.`,
  f4_bonus_sem_saldo: `⚠️ *SALDO INSUFICIENTE!*\n💎 Seu bônus atual: R$ 0,00`,
  f4_bonus_pergunta:
    `💎 *RESGATAR BÔNUS*\n\n` +
    `⏳ Você possui R$ {bonus} em bônus.\n\n` +
    `Informe a quantidade que deseja converter em saldo.\n\n` +
    `Você tem {segundos} segundos para responder.`,
  f4_bonus_cancelado: `❌ *Operação cancelada com sucesso.*\n\nNada foi creditado ao seu saldo.`,
  f4_bonus_expirado: `⏰ *Bônus expirado.*\n\nTente gerar novamente.`,
  f4_bonus_invalido: `⚠️ *Valor inválido.*\n\nDigite um valor entre R$ 0,01 e R$ {bonus}.`,
  f4_bonus_convertido:
    `🎉 *BÔNUS CONVERTIDO COM SUCESSO!*\n\n` +
    `💰 Valor convertido: R$ {convertido}\n` +
    `👛 Saldo anterior: R$ {saldoAnterior}\n` +
    `💳 Saldo atual: R$ {saldoAtual}\n\n` +
    `✅ O valor já está disponível para utilização!`,
};

// ============================================================================
// HELPERS DE CONFIG
// ============================================================================
function getMsg(key) {
  const cfg = adminStore.getConfig();
  const custom = cfg?.mensagens?.[key];
  if (typeof custom === 'string' && custom.trim() !== '') return custom;
  return DEFAULTS_MSG[key] || '';
}

function render(tpl, vars = {}) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m
  );
}

function money(c) { return ((Number(c) || 0) / 100).toFixed(2).replace('.', ','); }
function valorNumerico(c) { return ((Number(c) || 0) / 100).toFixed(2).replace('.', ','); }

function btnReply(text, id) {
  const params = JSON.stringify({ display_text: text, id });
  return { type: 'quick_reply', name: 'quick_reply', text, id, buttonParamsJson: params, paramsJson: params };
}

// ============================================================================
// CONFIG DA CONTA (mensagens dinâmicas)
// ============================================================================
const CONTA_CONFIG = {
  LOJA_NOME: process.env.LOJA_NOME || 'DOGUINHA STORE',
  TIMEOUT_BONUS_SEGUNDOS: 80,

  MSG_MINHA_CONTA: (d) => render(getMsg('f4_minha_conta'), {
    nome: d.nome || '-', telegramId: d.telegramId || '-', numero: d.numero || '-',
    indicador: d.indicador || '-', cargo: d.cargo || 'Cliente',
    saldo: money(d.saldo), bonus: money(d.bonus),
  }),
  MSG_HISTORICO_CAPTION: () => getMsg('f4_historico_caption'),
  MSG_HISTORICO_VAZIO_CAPTION: () => getMsg('f4_historico_vazio'),
  MSG_RESGATAR_BONUS_SEM_SALDO: () => getMsg('f4_bonus_sem_saldo'),
  MSG_RESGATAR_BONUS_PERGUNTA: (bonus) =>
    render(getMsg('f4_bonus_pergunta'), {
      bonus: money(bonus),
      segundos: CONTA_CONFIG.TIMEOUT_BONUS_SEGUNDOS || 80,
    }),
  MSG_BONUS_CANCELADO: () => getMsg('f4_bonus_cancelado'),
  MSG_BONUS_EXPIRADO: () => getMsg('f4_bonus_expirado'),
  MSG_BONUS_VALOR_INVALIDO: (bonus) => render(getMsg('f4_bonus_invalido'), { bonus: money(bonus) }),
  MSG_BONUS_CONVERTIDO: (convertido, saldoAnterior, saldoAtual) =>
    render(getMsg('f4_bonus_convertido'), {
      convertido: money(convertido),
      saldoAnterior: money(saldoAnterior),
      saldoAtual: money(saldoAtual),
    }),
};

const estadosBonus = new Map();

// ============================================================================
// TELAS WHATSAPP
// ============================================================================
async function enviarMinhaConta(sock, jid, usuario) {
  const loja = adminStore.getConfig()?.loja?.nome || CONTA_CONFIG.LOJA_NOME;
  const texto = CONTA_CONFIG.MSG_MINHA_CONTA({
    nome: usuario.nome || '-',
    telegramId: usuario.telegramId || '-',
    numero: usuario.numero || '-',
    indicador: usuario.indicador || '-',
    cargo: usuario.cargo || 'Cliente',
    saldo: usuario.saldo || 0,
    bonus: usuario.bonus || 0,
  });

  await sock.sendMessage(jid, {
    interactive: {
      body: texto,
      footer: loja,
      nativeFlow: {
        buttons: [
          btnReply('🛍️ Minhas Compras', 'conta_minhas_compras'),
          btnReply('💎 Resgatar Bônus', 'conta_resgatar_bonus'),
          btnReply('🏠 Menu Principal', 'menu_principal'),
        ],
      },
    },
  });
}

async function enviarMinhasCompras(sock, jid, usuario) {
  const loja = adminStore.getConfig()?.loja?.nome || CONTA_CONFIG.LOJA_NOME;
  const compras = Array.isArray(usuario.compras) ? usuario.compras : [];

  if (!compras.length) {
    return sock.sendMessage(jid, {
      interactive: {
        body: CONTA_CONFIG.MSG_HISTORICO_VAZIO_CAPTION(),
        footer: loja,
        nativeFlow: { buttons: [btnReply('🏠 Menu Principal', 'menu_principal')] },
      },
    });
  }

  // Tenta gerar PDF com pdfkit
  try {
    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument({ margin: 40 });
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    const pronto = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

    doc.fontSize(18).text('Histórico de Compras - ' + loja, { align: 'center' });
    doc.moveDown();

    compras.forEach((c, i) => {
      const data = c.data ? new Date(c.data).toLocaleString('pt-BR') : '-';
      doc.fontSize(12).text(`${i + 1}. ${c.nome || c.id || 'Produto'}`);
      doc.fontSize(10).text(`Valor: ${money(c.preco || 0)}  |  Data: ${data}`);
      if (c.link) doc.fontSize(10).fillColor('blue').text(`Link: ${c.link}`).fillColor('black');
      doc.moveDown(0.5);
    });

    doc.end();
    const buffer = await pronto;

    await sock.sendMessage(jid, {
      document: buffer,
      fileName: 'historico_compras.pdf',
      mimetype: 'application/pdf',
      caption: CONTA_CONFIG.MSG_HISTORICO_CAPTION(),
    }).catch(() => null);
  } catch (_) {
    // fallback silencioso para texto
  }

  const resumo = compras.map((c, i) =>
    `${i + 1}. *${c.nome || c.id}* — ${money(c.preco || 0)}${c.link ? `\n🔗 ${c.link}` : ''}`
  ).join('\n\n');

  await sock.sendMessage(jid, {
    interactive: {
      body: `🛍️ *Minhas Compras*\n\n${resumo}`.slice(0, 3500),
      footer: loja,
      nativeFlow: {
        buttons: [
          btnReply('📋 Minha Conta', 'menu_minha_conta'),
          btnReply('🏠 Menu Principal', 'menu_principal'),
        ],
      },
    },
  });
}

async function iniciarResgateBonus(sock, jid, userJid, usuario) {
  const loja = adminStore.getConfig()?.loja?.nome || CONTA_CONFIG.LOJA_NOME;
  const bonus = Number(usuario.bonus || 0);

  if (bonus <= 0) {
    return sock.sendMessage(jid, {
      interactive: {
        body: CONTA_CONFIG.MSG_RESGATAR_BONUS_SEM_SALDO(),
        footer: loja,
        nativeFlow: {
          buttons: [
            btnReply('📋 Minha Conta', 'menu_minha_conta'),
            btnReply('🏠 Menu Principal', 'menu_principal'),
          ],
        },
      },
    });
  }

  const estado = estadosBonus.get(userJid) || {};
  estado.aguardandoValorBonus = true;
  estado.expiraEm = Date.now() + (CONTA_CONFIG.TIMEOUT_BONUS_SEGUNDOS * 1000);
  estadosBonus.set(userJid, estado);

  const texto = CONTA_CONFIG.MSG_RESGATAR_BONUS_PERGUNTA(bonus);

  await sock.sendMessage(jid, {
    interactive: {
      body: texto,
      footer: loja,
      nativeFlow: {
        buttons: [
          btnReply('❌ Cancelar', 'conta_cancelar_bonus'),
          btnReply('📋 Minha Conta', 'menu_minha_conta'),
        ],
      },
    },
  });
}

async function processarValorBonus(sock, jid, userJid, texto, usuario) {
  const loja = adminStore.getConfig()?.loja?.nome || CONTA_CONFIG.LOJA_NOME;
  const estado = estadosBonus.get(userJid);
  if (!estado?.aguardandoValorBonus) return;

  if (estado.expiraEm && Date.now() > estado.expiraEm) {
    estado.aguardandoValorBonus = false;
    estadosBonus.set(userJid, estado);
    return sock.sendMessage(jid, { text: CONTA_CONFIG.MSG_BONUS_EXPIRADO() });
  }

  const limpo = String(texto).replace(/R\$/gi, '').replace(/\s/g, '').replace(',', '.').trim();
  const num = parseFloat(limpo);
  const bonusDisponivel = Number(usuario.bonus || 0);
  const centavos = Math.round(num * 100);

  if (isNaN(num) || centavos <= 0 || centavos > bonusDisponivel) {
    const msg = CONTA_CONFIG.MSG_BONUS_VALOR_INVALIDO(bonusDisponivel);
    return sock.sendMessage(jid, { text: msg });
  }

  const saldoAnterior = Number(usuario.saldo || 0);
  usuario.bonus = bonusDisponivel - centavos;
  usuario.saldo = saldoAnterior + centavos;

  estado.aguardandoValorBonus = false;
  estadosBonus.set(userJid, estado);

  const msg = CONTA_CONFIG.MSG_BONUS_CONVERTIDO(centavos, saldoAnterior, usuario.saldo);

  await sock.sendMessage(jid, {
    interactive: {
      body: msg,
      footer: loja,
      nativeFlow: {
        buttons: [
          btnReply('📋 Minha Conta', 'menu_minha_conta'),
          btnReply('🏠 Menu Principal', 'menu_principal'),
        ],
      },
    },
  });
}

async function cancelarBonus(sock, jid, userJid) {
  const loja = adminStore.getConfig()?.loja?.nome || CONTA_CONFIG.LOJA_NOME;
  const estado = estadosBonus.get(userJid);
  if (estado) {
    estado.aguardandoValorBonus = false;
    estadosBonus.set(userJid, estado);
  }
  await sock.sendMessage(jid, {
    interactive: {
      body: CONTA_CONFIG.MSG_BONUS_CANCELADO(),
      footer: loja,
      nativeFlow: { buttons: [btnReply('🏠 Menu Principal', 'menu_principal')] },
    },
  });
}

// ============================================================================
// HANDLER PRINCIPAL DO FLUXO 4
// ============================================================================
async function processarFluxoConta(sock, jid, userJid, buttonId, textoRecebido, usuario) {
  try {
    if (!usuario || typeof usuario !== 'object') {
      usuario = { saldo: 0, bonus: 0, compras: [], nome: 'Usuário' };
    }

    if (buttonId === 'menu_minha_conta') {
      return enviarMinhaConta(sock, jid, usuario);
    }
    if (buttonId === 'conta_minhas_compras') {
      return enviarMinhasCompras(sock, jid, usuario);
    }
    if (buttonId === 'conta_resgatar_bonus') {
      return iniciarResgateBonus(sock, jid, userJid, usuario);
    }
    if (buttonId === 'conta_cancelar_bonus') {
      return cancelarBonus(sock, jid, userJid);
    }

    const estado = estadosBonus.get(userJid);
    if (!buttonId && textoRecebido && estado?.aguardandoValorBonus) {
      return processarValorBonus(sock, jid, userJid, textoRecebido, usuario);
    }
  } catch (error) {
    console.error('[FLOW4] Erro:', error);
    try {
      await sock.sendMessage(jid, {
        text: '⚠️ Ocorreu um erro ao processar sua solicitação. Tente novamente.',
      });
    } catch (_) {}
  }
}

// ============================================================================
// EXPORTS
// ============================================================================
Object.assign(module.exports, {
  processarFluxoConta,
  estadosBonus,
  CONTA_CONFIG,
  getMsg,
  render,
  DEFAULTS_MSG,
});
