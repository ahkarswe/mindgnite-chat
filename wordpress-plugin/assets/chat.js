(function () {
  if (typeof window === 'undefined' || !window.MindgniteChatConfig) return;

  const config = window.MindgniteChatConfig;
  const endpoint = config.endpoint;
  if (!endpoint) return;

  const STORAGE_KEY = 'mindgnite_chat_conversation_id';
  let conversationId = sessionStorage.getItem(STORAGE_KEY) || '';
  let currentLanguage = config.defaultLanguage || 'auto';
  let isOpen = false;
  let isLoading = false;

  // Create root container
  const root = document.createElement('div');
  root.id = 'mindgnite-chat-root';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'mg-chat-toggle';
  toggleBtn.setAttribute('aria-label', 'Open Mindgnite AI Chat');
  toggleBtn.textContent = 'AI Chat';

  const panel = document.createElement('div');
  panel.className = 'mg-chat-panel mg-hidden';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Mindgnite Knowledge Assistant');

  // Header
  const header = document.createElement('div');
  header.className = 'mg-chat-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'mg-chat-title-wrap';
  const title = document.createElement('strong');
  title.textContent = 'Mindgnite AI';
  const subtitle = document.createElement('span');
  subtitle.textContent = 'Ask in Myanmar or English';
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);

  const controls = document.createElement('div');
  controls.className = 'mg-chat-controls';

  const langSelect = document.createElement('select');
  langSelect.className = 'mg-chat-lang';
  langSelect.setAttribute('aria-label', 'Language');
  [
    { value: 'auto', label: 'Auto' },
    { value: 'my', label: 'MY' },
    { value: 'en', label: 'EN' },
  ].forEach((opt) => {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if (opt.value === currentLanguage) o.selected = true;
    langSelect.appendChild(o);
  });
  langSelect.addEventListener('change', () => {
    currentLanguage = langSelect.value;
  });

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'mg-chat-icon-btn';
  clearBtn.textContent = 'Clear';
  clearBtn.title = 'Clear conversation';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mg-chat-icon-btn';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', 'Close chat');

  controls.appendChild(langSelect);
  controls.appendChild(clearBtn);
  controls.appendChild(closeBtn);
  header.appendChild(titleWrap);
  header.appendChild(controls);

  // Messages area
  const messagesEl = document.createElement('div');
  messagesEl.className = 'mg-chat-messages';

  // Form
  const form = document.createElement('form');
  form.className = 'mg-chat-form';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'mg-chat-input';
  input.placeholder = 'မေးခွန်းမေးပါ / Ask a question...';
  input.maxLength = 1000;
  input.required = true;

  const sendBtn = document.createElement('button');
  sendBtn.type = 'submit';
  sendBtn.className = 'mg-chat-send';
  sendBtn.textContent = 'Send';

  form.appendChild(input);
  form.appendChild(sendBtn);

  panel.appendChild(header);
  panel.appendChild(messagesEl);
  panel.appendChild(form);

  root.appendChild(panel);
  root.appendChild(toggleBtn);
  document.body.appendChild(root);

  function addWelcomeMessage() {
    appendMessage(
      'assistant',
      'မင်္ဂလာပါ! Mindgnite.com ရှိ Cloud, DevOps နှင့် နည်းပညာဆောင်းပါးများအကြောင်း မြန်မာ သို့မဟုတ် အင်္ဂလိပ်ဘာသာဖြင့် မေးမြန်းနိုင်ပါသည်။'
    );
  }

  function escapeHtml(value) {
    return value.replace(/[&<>'"]/g, (character) => {
      const entities = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
      };
      return entities[character];
    });
  }

  function renderInlineMarkdown(value) {
    let html = escapeHtml(value);
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return html;
  }

  function renderMarkdown(value) {
    const lines = String(value || '').replace(/\r\n/g, '\n').split('\n');
    const output = [];
    let inList = false;

    lines.forEach((line) => {
      const listMatch = line.match(/^\s*[-*]\s+(.+)$/);
      if (listMatch) {
        if (!inList) {
          output.push('<ul>');
          inList = true;
        }
        output.push(`<li>${renderInlineMarkdown(listMatch[1])}</li>`);
        return;
      }

      if (inList) {
        output.push('</ul>');
        inList = false;
      }

      if (line.trim() === '') {
        output.push('<br>');
      } else {
        output.push(`${renderInlineMarkdown(line)}<br>`);
      }
    });

    if (inList) output.push('</ul>');
    return output.join('').replace(/(<br>)+$/, '');
  }

  function appendMessage(role, text, sources, isError) {
    const bubble = document.createElement('div');
    bubble.className = 'mg-msg mg-msg-' + role + (isError ? ' mg-msg-error' : '');

    const textEl = document.createElement('div');
    textEl.className = 'mg-msg-text';
    if (role === 'assistant' && !isError) {
      textEl.innerHTML = renderMarkdown(text);
    } else {
      textEl.textContent = text;
    }
    bubble.appendChild(textEl);

    if (Array.isArray(sources) && sources.length > 0) {
      const srcWrap = document.createElement('div');
      srcWrap.className = 'mg-msg-sources';
      const label = document.createElement('div');
      label.className = 'mg-sources-label';
      label.textContent = 'Sources:';
      srcWrap.appendChild(label);

      sources.forEach((src) => {
        if (!src || !src.url) return;
        const link = document.createElement('a');
        link.href = src.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = src.title || src.url;
        srcWrap.appendChild(link);
      });

      bubble.appendChild(srcWrap);
    }

    messagesEl.appendChild(bubble);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return bubble;
  }

  function togglePanel(open) {
    isOpen = typeof open === 'boolean' ? open : !isOpen;
    panel.classList.toggle('mg-hidden', !isOpen);
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    if (isOpen && messagesEl.children.length === 0) {
      addWelcomeMessage();
    }
    if (isOpen) {
      input.focus();
    }
  }

  toggleBtn.addEventListener('click', () => togglePanel());
  closeBtn.addEventListener('click', () => togglePanel(false));

  clearBtn.addEventListener('click', () => {
    conversationId = '';
    sessionStorage.removeItem(STORAGE_KEY);
    messagesEl.innerHTML = '';
    addWelcomeMessage();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isLoading) return;

    const message = input.value.trim();
    if (!message) return;

    appendMessage('user', message);
    input.value = '';
    isLoading = true;
    sendBtn.disabled = true;

    const loadingBubble = appendMessage('assistant', 'Thinking...');
    loadingBubble.classList.add('mg-msg-loading');

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          conversationId: conversationId || undefined,
          language: currentLanguage,
        }),
      });

      const data = await res.json().catch(() => ({}));
      loadingBubble.remove();

      if (!res.ok) {
        appendMessage(
          'assistant',
          data.error || 'Sorry, something went wrong. Please try again.',
          null,
          true
        );
        return;
      }

      if (data.conversationId) {
        conversationId = data.conversationId;
        sessionStorage.setItem(STORAGE_KEY, conversationId);
      }

      appendMessage('assistant', data.answer || '', data.sources || []);
    } catch (_err) {
      loadingBubble.remove();
      appendMessage(
        'assistant',
        'Network error: Unable to reach the chatbot service.',
        null,
        true
      );
    } finally {
      isLoading = false;
      sendBtn.disabled = false;
      input.focus();
    }
  });
})();
