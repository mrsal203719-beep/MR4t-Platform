'use strict';

const config = require('./config');
const { AI_ASSISTANTS } = require('./catalog');

function getAssistant(slug) {
  return AI_ASSISTANTS.find((a) => a.slug === slug) || null;
}

async function complete(assistantSlug, messages, lang = 'ar') {
  const assistant = getAssistant(assistantSlug);
  if (!assistant) throw Object.assign(new Error('unknown_assistant'), { status: 404 });
  if (!Array.isArray(messages) || !messages.length) throw Object.assign(new Error('empty_messages'), { status: 400 });

  const sanitized = messages.slice(-16).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || '').slice(0, 4000),
  }));
  const systemPrompt = lang === 'en' ? assistant.system_en : assistant.system_ar;

  if (!config.AI_URL) {
    return {
      configured: false,
      reply: lang === 'en'
        ? `**${assistant.name_en}** is ready, but no AI model endpoint is connected yet. To activate live responses, set \`MR4T_AI_URL\` (an OpenAI-compatible \`/v1/chat/completions\` URL) in your environment and restart the server.\n\nTry these starter prompts: ${assistant.prompts_en.join(' · ')}`
        : `**${assistant.name_ar}** جاهز، لكن لم يتم ربط محرك الذكاء الاصطناعي بعد. لتفعيل الردود الحية، اضبط المتغير \`MR4T_AI_URL\` (رابط متوافق مع OpenAI Chat Completions) في متغيرات البيئة ثم أعد تشغيل الخادم.\n\nجرّب هذه البدايات: ${assistant.prompts_ar.join(' · ')}`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.AI_TIMEOUT_MS);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (config.AI_KEY) headers.Authorization = `Bearer ${config.AI_KEY}`;
    const response = await fetch(config.AI_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.AI_MODEL,
        temperature: 0.7,
        max_tokens: 1500,
        messages: [{ role: 'system', content: systemPrompt }, ...sanitized],
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 300);
      throw Object.assign(new Error(`ai_upstream_${response.status}: ${detail}`), { status: 502 });
    }
    const payload = await response.json();
    const reply = payload?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) throw Object.assign(new Error('ai_empty_reply'), { status: 502 });
    return { configured: true, reply: reply.slice(0, 12000), model: payload.model || config.AI_MODEL };
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new Error('ai_timeout'), { status: 504 });
    if (err.status) throw err;
    throw Object.assign(new Error('ai_unreachable'), { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { getAssistant, complete };
