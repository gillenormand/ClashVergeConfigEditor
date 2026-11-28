/**
WARP config generator · amnezia-wg
Режимы:
"standard": генерирует с нуля из config-template.yaml.
"custom":   берёт ваш YAML и ДОПИСЫВАЕТ новые прокси.
*/
(function () {
'use strict';
// ============================================================
 // 1. СОСТОЯНИЕ
 // ============================================================
 let STANDARD_CONFIG = '';
 // ============================================================
 // 2. DOM
 // ============================================================
 const $ = (id) => document.getElementById(id);
 const baseConfigEl = $('baseConfig');
 const ipListEl     = $('ipList');
 const outputEl     = $('output');
 const generateBtn  = $('generateBtn');
 const resetBtn     = $('resetBtn');
 const copyBtn      = $('copyBtn');
 const cleanBtn     = $('cleanBtn'); // Новая кнопка
 const statusMsg    = $('statusMsg');
 const radioInputs  = document.querySelectorAll('input[name="configMode"]');
 // ============================================================
 // 3. ЗАГРУЗКА ШАБЛОНА
 // ============================================================
 async function loadStandardConfig() {
     try {
         const res = await fetch('config-template.yaml', { cache: 'no-store' });
         if (!res.ok) throw new Error(`HTTP ${res.status}`);
         STANDARD_CONFIG = await res.text();
         console.log('[warp-gen] Шаблон загружен, длина:', STANDARD_CONFIG.length);
     } catch (err) {
         console.error('[warp-gen] Не удалось загрузить config-template.yaml:', err);
         STANDARD_CONFIG = '';
         showStatus('⚠️ Шаблон не загружен — используйте «Свой конфиг»', 'warn');
     }
 }
 // ============================================================
 // 4. ВСПОМОГАТЕЛЬНЫЕ
 // ============================================================
 function showStatus(text, type) {
     type = type || 'ok';
     statusMsg.textContent = text;
     statusMsg.style.color =
         type === 'warn' ? '#e0a030' :
         type === 'err'  ? '#e05050' :
                           '#69b06d';
     if (type !== 'ok') {
         setTimeout(function () { statusMsg.textContent = ''; }, 4000);
     }
 }
 function getSelectedMode() {
     for (let i = 0; i < radioInputs.length; i++) {
         if (radioInputs[i].checked) return radioInputs[i].value;
     }
     return 'standard';
 }
 // ============================================================
 // 5. ПЕРЕКЛЮЧАТЕЛЬ
 // ============================================================
 function applyMode() {
     const mode = getSelectedMode();
     if (mode === 'custom') {
         baseConfigEl.disabled = false;
         if (!baseConfigEl.value.trim()) baseConfigEl.focus();
     } else {
         baseConfigEl.disabled = true;
     }
 }
 radioInputs.forEach(function (r) { r.addEventListener('change', applyMode); });
 // ============================================================
 // 6. ПАРСИНГ IP:PORT
 // ============================================================
 function parseIpList(raw) {
     const lines = raw.split(/\r?\n/);
     const result = [];
     for (let i = 0; i < lines.length; i++) {
         let line = lines[i].trim();
         if (!line) continue;
         const hashIdx = line.indexOf('#');
         if (hashIdx !== -1) line = line.slice(0, hashIdx).trim();
         if (!line) continue;
         const m = line.match(/^([0-9a-fA-F\.:\[\]]+):(\d{1,5})$/);
         if (!m) {
             console.warn('[warp-gen] Пропущена строка (не ip:port):', line);
             continue;
         }
         const port = parseInt(m[2], 10);
         if (port < 1 || port > 65535) {
             console.warn('[warp-gen] Невалидный порт:', line);
             continue;
         }
         result.push({ server: m[1], port: String(port) });
     }
     return result;
 }

 // ============================================================
 // 7. ОЧИСТКА СПИСКА IP (НОВАЯ ФУНКЦИЯ)
 // ============================================================
 function cleanIpList() {
     const raw = ipListEl.value;
     if (!raw) return;

     // Ищем все вхождения IPv4:Port
     // Регулярка ищет паттерн: цифры.цифры.цифры.цифры:порт
     const regex = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}:\d+)/g;
     const matches = raw.match(regex);

     if (matches && matches.length > 0) {
         // Убираем дубликаты (опционально, если нужно)
         // const uniqueMatches = [...new Set(matches)];
         
         ipListEl.value = matches.join('\n');
         showStatus(`✅ Найдено и очищено: ${matches.length} адресов`, 'ok');
     } else {
         showStatus('❌ Адреса IP:PORT не найдены', 'err');
     }
 }

 // ============================================================
 // 8. ГЕНЕРАЦИЯ
 // ============================================================
 function generateConfig() {
     const mode = getSelectedMode();
     const isCustom = (mode === 'custom');
     let base = '';
     if (isCustom) {
         base = baseConfigEl.value.trim();
         if (!base) {
             showStatus('❌ Вставьте свой конфиг', 'err');
             return null;
         }
     } else {
         base = (STANDARD_CONFIG || '').trim();
         if (!base) {
             showStatus('❌ Стандартный конфиг не загружен (нужен HTTP-сервер)', 'err');
             return null;
         }
     }
     // 1. IP:PORT
     const ips = parseIpList(ipListEl.value);
     if (ips.length === 0) {
         showStatus('❌ Список IP пуст или невалиден', 'err');
         return null;
     }
     // 2. Границы секций
     const proxiesMatch = base.match(/^proxies:\s*$/m);
     const proxiesIdx = proxiesMatch ? proxiesMatch.index : -1;
     const groupsMatch = base.match(/^proxy-groups:\s*$/m);
     let head = '', existingProxies = '', tail = '';
     if (proxiesIdx !== -1) {
         head = base.slice(0, proxiesIdx).replace(/\s+$/, '');
         const afterProxies = base.slice(proxiesIdx + proxiesMatch[0].length);
         if (groupsMatch) {
             const groupsIdxInAfter = groupsMatch.index - proxiesIdx - proxiesMatch[0].length;
             if (groupsIdxInAfter >= 0) {
                 existingProxies = afterProxies.slice(0, groupsIdxInAfter).trim();
                 tail = base.slice(groupsMatch.index);
             } else {
                 existingProxies = afterProxies.trim();
             }
         } else {
             existingProxies = afterProxies.trim();
         }
     } else {
         head = base.replace(/\s+$/, '');
     }
     // 3. Болванка
     let templateItem = null;
     if (existingProxies) {
         const items = splitProxyItems(existingProxies);
         if (items.length > 0) templateItem = items[0];
     }
     if (!templateItem && STANDARD_CONFIG) {
         const sb = extractProxiesBlock(STANDARD_CONFIG);
         if (sb) {
             const items = splitProxyItems(sb);
             if (items.length > 0) templateItem = items[0];
         }
     }
     if (!templateItem) {
         showStatus('❌ Нет шаблона прокси для клонирования', 'err');
         return null;
     }
     // 4. Стартовый номер имени
     let startIndex = 0;
     if (isCustom && existingProxies) {
         const items = splitProxyItems(existingProxies);
         let maxN = 0;
         items.forEach(function (it) {
             const nm = extractProxyName(it);
             if (!nm) return;
             const m = nm.match(/^Стандартный\s+(\d+)$/);
             if (m) {
                 const n = parseInt(m[1], 10);
                 if (n > maxN) maxN = n;
             }
         });
         startIndex = maxN;
     }
     // 5. Разбираем болванку ОДИН РАЗ на структуру
     const tpl = parseTemplateItem(templateItem);
     // 6. Генерируем новые прокси
     const newProxies = [];
     const newNames = [];
     ips.forEach(function (ip, i) {
         const name = 'Стандартный ' + (startIndex + i + 1);
         newNames.push(name);
         const body = buildProxyFromTemplate(tpl, {
             name: name,
             server: ip.server,
             port: ip.port
         });
         newProxies.push(body);
     });
     // 7. Итоговый блок proxies
     let proxiesOut;
     if (isCustom && existingProxies) {
         proxiesOut = 'proxies:\n' + existingProxies + '\n' + newProxies.join('\n');
     } else {
         proxiesOut = 'proxies:\n' + newProxies.join('\n');
     }
     // 8. proxy-groups → WARP → proxies
     let tailOut = tail;
     if (tail) {
         tailOut = rewriteGroupsProxies(tail, newNames, /*append=*/isCustom);
     }
     // 9. Склейка
     const parts = [];
     if (head) parts.push(head);
     parts.push('', proxiesOut);
     if (tailOut) parts.push('', tailOut);
     return parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
 }
 // --- разбор болванки ---
 /**
  * Упрощенный и надежный парсер болванки.
  * Вырезает name, server, port и anchor, оставляя остальное.
  */
 function parseTemplateItem(itemText) {
     const lines = itemText.split('\n');
     let namePrefix = '';
     let anchorLine = null;
     let indent = '  ';
     const otherLines = [];
     for (let i = 0; i < lines.length; i++) {
         const line = lines[i];
         // Ищем имя
         if (!namePrefix) {
             const m = line.match(/^(\s*-\s+name:\s*)/);
             if (m) {
                 namePrefix = m[1];
                 // Определяем отступ для вложенных ключей (обычно на 2 пробела больше чем тире)
                 const dashIndent = line.match(/^(\s*)-\s+/)[1].length;
                 indent = ' '.repeat(dashIndent + 2);
                 continue; // Пропускаем строку имени, мы её пересоберем
             }
         }
         // Ищем якорь
         if (/^\s*<<:\s*\*warp-common\s*$/.test(line)) {
             anchorLine = line;
             continue;
         }
         // Игнорируем старые server и port (чтобы заменить их новыми)
         if (/^\s*server:\s*/.test(line) || /^\s*port:\s*/.test(line)) {
             continue;
         }
         // Все остальные строки сохраняем
         otherLines.push(line);
     }
     if (!namePrefix) {
         return { raw: itemText };
     }
     return {
         namePrefix: namePrefix,
         otherLines: otherLines, // Все строки кроме name, server, port, anchor
         anchorLine: anchorLine,
         indent: indent
     };
 }
 /**
  * Собирает прокси-элемент из структуры и новых opts.
  */
 function buildProxyFromTemplate(tpl, opts) {
     if (tpl.raw) return tpl.raw;
     const out = [];
     // 1. Name
     out.push(tpl.namePrefix + JSON.stringify(opts.name));
     // 2. Anchor (если есть)
     if (tpl.anchorLine) {
         out.push(tpl.anchorLine);
     }
     // 3. Новые Server и Port (вставляем сразу после якоря или имени)
     out.push(tpl.indent + 'server: ' + opts.server);
     out.push(tpl.indent + 'port: ' + opts.port);
     // 4. Остальные строки (ключи, amnezia-wg-option и т.д.)
     for (let i = 0; i < tpl.otherLines.length; i++) {
         out.push(tpl.otherLines[i]);
     }
     return out.join('\n');
 }
 // --- утилиты ---
 function extractProxiesBlock(base) {
     const startMatch = base.match(/^proxies:\s*$/m);
     if (!startMatch) return null;
     const start = startMatch.index + startMatch[0].length;
     const rest = base.slice(start);
     const stopMatch = rest.match(/^proxy-groups:\s*$/m);
     const block = stopMatch ? rest.slice(0, stopMatch.index) : rest;
     return block.trim() || null;
 }
 function splitProxyItems(block) {
     const lines = block.split('\n');
     const items = [];
     let current = null;
     for (let i = 0; i < lines.length; i++) {
         const line = lines[i];
         if (/^\s*-\s+/.test(line)) {
             if (current) items.push(current.join('\n'));
             current = [line];
         } else if (current) {
             current.push(line);
         }
     }
     if (current) items.push(current.join('\n'));
     return items;
 }
 function extractProxyName(itemText) {
     const m = itemText.match(/^\s*-\s+name:\s*(.+)$/m);
     if (!m) return null;
     let v = m[1].trim();
     if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
         v = v.slice(1, -1);
     }
     return v;
 }
 /**
  * Обновляет proxy-groups → WARP → proxies.
  * append=true  → старые сохраняются, новые дописываются в конец.
  * append=false → старые удаляются, остаются только новые.
  */
 function rewriteGroupsProxies(tail, newNames, append) {
     const lines = tail.split('\n');
     const out = [];
     const newLines = newNames.map(function (n) {
         return '    - ' + JSON.stringify(n);
     });
     let state = 'before';
     let inserted = false;
     let warpIndent = -1;
     let proxiesIndent = -1;
     for (let i = 0; i < lines.length; i++) {
         const line = lines[i];
         const trimmed = line.trim();
         const indent = line.length - line.trimStart().length;
         const isListItem = /^\s*-\s+/.test(line);
         if (state === 'before') {
             const m = line.match(/^(\s*)-\s+name:\s*WARP\s*$/);
             if (m) {
                 warpIndent = m[1].length;
                 state = 'inWarp';
             }
             out.push(line);
             continue;
         }
         if (state === 'inWarp') {
             if (trimmed !== '' && !trimmed.startsWith('#') && indent <= warpIndent && !isListItem) {
                 if (!inserted && proxiesIndent !== -1) {
                     out.push.apply(out, newLines);
                     inserted = true;
                 }
                 state = 'done';
                 out.push(line);
                 continue;
             }
             const m = line.match(/^(\s*)proxies:\s*$/);
             if (m) {
                 proxiesIndent = m[1].length;
                 state = 'inProxies';
                 out.push(line);
                 continue;
             }
             out.push(line);
             continue;
         }
         if (state === 'inProxies') {
             if (trimmed === '' || (indent <= proxiesIndent && !isListItem)) {
                 if (!inserted) {
                     out.push.apply(out, newLines);
                     inserted = true;
                 }
                 state = 'afterProxies';
                 out.push(line);
                 continue;
             }
             if (append) {
                 out.push(line);
             }
             continue;
         }
         if (state === 'afterProxies') {
             if (trimmed !== '' && !trimmed.startsWith('#') && indent <= warpIndent && !isListItem) {
                 state = 'done';
             }
         }
         out.push(line);
     }
     if (!inserted && proxiesIndent !== -1) {
         out.push.apply(out, newLines);
     }
     return out.join('\n');
 }
 // ============================================================
 // 9. ОБРАБОТЧИКИ
 // ============================================================
 function onGenerate() {
     const cfg = generateConfig();
     if (cfg === null) return;
     outputEl.textContent = cfg;
     showStatus('✅ Конфиг сгенерирован', 'ok');
 }
 function onReset() {
     radioInputs.forEach(function (r) { r.checked = (r.value === 'standard'); });
     baseConfigEl.value = '';
     baseConfigEl.disabled = true;
     ipListEl.value = '';
     outputEl.textContent = '';
     statusMsg.textContent = '';
 }
 async function onCopy() {
     const text = outputEl.textContent;
     if (!text) {
         showStatus('❌ Нечего копировать', 'err');
         return;
     }
     try {
         await navigator.clipboard.writeText(text);
         showStatus('📋 Скопировано', 'ok');
     } catch (err) {
         const ta = document.createElement('textarea');
         ta.value = text;
         ta.style.position = 'fixed';
         ta.style.opacity = '0';
         document.body.appendChild(ta);
         ta.select();
         try {
             document.execCommand('copy');
             showStatus('📋 Скопировано', 'ok');
         } catch (e) {
             showStatus('❌ Не удалось скопировать', 'err');
         }
         document.body.removeChild(ta);
     }
 }
 // ============================================================
 // 10. ИНИЦИАЛИЗАЦИЯ
 // ============================================================
 generateBtn.addEventListener('click', onGenerate);
 resetBtn.addEventListener('click', onReset);
 copyBtn.addEventListener('click', onCopy);
 cleanBtn.addEventListener('click', cleanIpList); // Обработчик очистки
 
 [baseConfigEl, ipListEl].forEach(function (el) {
     el.addEventListener('keydown', function (e) {
         if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
             e.preventDefault();
             onGenerate();
         }
     });
 });
 loadStandardConfig().then(applyMode);
})();