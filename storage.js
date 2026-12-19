// 基于浏览器 IndexedDB 的 0 成本本地持久化存储（支持几百 MB 电子教材文本、课堂历史与错题本）
const DB_NAME = 'exam_prep_studio_db';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('materials')) {
        db.createObjectStore('materials', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('lessons')) {
        db.createObjectStore('lessons', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('mistakes')) {
        db.createObjectStore('mistakes', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function putItem(storeName, item) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve(item);
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteItem(storeName, id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export const dbStore = {
  listMaterials: async () => (await getAll('materials')).sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || '')),
  saveMaterial: (item) => putItem('materials', item),
  deleteMaterial: (id) => deleteItem('materials', id),

  listLessons: async () => (await getAll('lessons')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
  saveLesson: (item) => putItem('lessons', item),
  deleteLesson: (id) => deleteItem('lessons', id),

  listMistakes: async () => (await getAll('mistakes')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
  saveMistake: (item) => putItem('mistakes', item),
  deleteMistake: (id) => deleteItem('mistakes', id),

  exportAll: async () => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    materials: await getAll('materials'),
    lessons: await getAll('lessons'),
    mistakes: await getAll('mistakes'),
  }),
  importAll: async (payload) => {
    if (!payload || typeof payload !== 'object') throw new Error('无效的备份文件');
    const stores = ['materials', 'lessons', 'mistakes'];
    for (const s of stores) {
      if (Array.isArray(payload[s])) {
        for (const item of payload[s]) {
          if (item && item.id) await putItem(s, item);
        }
      }
    }
  },
};

export async function extractFileTextInBrowser(file, onProgress) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.markdown') || file.type.startsWith('text/')) {
    const text = await file.text();
    return { text: text.trim(), pageCount: 1 };
  }

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    if (!window.pdfjsLib) {
      throw new Error('PDF 解析组件尚未加载完成，请稍后重试或检查网络');
    }
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const total = pdf.numPages;
    const maxPages = Math.min(total, 120);
    const chunks = [];
    for (let i = 1; i <= maxPages; i++) {
      if (onProgress) onProgress(i, maxPages);
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map((it) => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
      if (pageText) chunks.push(`[第${i}页] ${pageText}`);
    }
    return { text: chunks.join('\n'), pageCount: total };
  }

  throw new Error('暂仅支持 PDF、TXT、Markdown 格式电子教材');
}

export function searchRelevantMaterialContext(materials, keywords, maxChars = 2800) {
  const active = materials.filter((m) => m.active && m.text);
  if (active.length === 0) return '';

  const terms = keywords
    .flatMap((k) => String(k).split(/[、，,；;（）()\s/]+/))
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const snippets = [];
  for (const m of active) {
    const paragraphs = m.text.split(/\n+/).filter((p) => p.trim().length > 15);
    const scored = paragraphs
      .map((p) => {
        let score = 0;
        for (const t of terms) {
          if (p.includes(t)) score += 1;
        }
        return { p, score };
      })
      .sort((a, b) => b.score - a.score);

    const best = scored.slice(0, 4).map((x) => x.p).join('\n');
    if (best) {
      snippets.push(`【${m.year}版《${m.title}》摘录】\n${best}`);
    }
  }

  return snippets.join('\n\n').slice(0, maxChars);
}

const SETTINGS_KEY = 'exam_prep_ai_settings_v1';

export function loadAISettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {
        providerId: 'glm',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        apiKey: '',
        model: 'glm-4-flash',
      };
    }
    return JSON.parse(raw);
  } catch {
    return {
      providerId: 'glm',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      apiKey: '',
      model: 'glm-4-flash',
    };
  }
}

export function saveAISettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
