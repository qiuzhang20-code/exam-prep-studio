import {
  EXAM_TRACKS,
  FORMULA_CARDS,
  DAY_COMPARISON_ITEMS,
  CASE_PRACTICE_PRESETS,
  OFFLINE_QUIZ_BANK,
  PROVIDER_PRESETS,
} from './data.js';
import {
  dbStore,
  extractFileTextInBrowser,
  searchRelevantMaterialContext,
  loadAISettings,
  saveAISettings,
} from './storage.js';

const state = {
  tab: 'syllabus',
  trackId: 'cost-engineer',
  subjectId: 'cost-management',
  chapterId: 'cm-3',
  lessonMode: 'systematic',
  materials: [],
  lessons: [],
  mistakes: [],
  activeLesson: null,
  slideIndex: 0,
  autoPlaying: false,
  quizIndex: 0,
  quizAnswered: false,
  ai: loadAISettings(),
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function getCurrentTrack() {
  return EXAM_TRACKS.find((t) => t.id === state.trackId) || EXAM_TRACKS[0];
}
function getCurrentSubject() {
  const track = getCurrentTrack();
  return track.subjects.find((s) => s.id === state.subjectId) || track.subjects[0];
}
function getCurrentChapter() {
  const sub = getCurrentSubject();
  return sub.chapters.find((c) => c.id === state.chapterId) || sub.chapters[0];
}

function switchTab(tabId) {
  state.tab = tabId;
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('hidden', p.id !== `tab-${tabId}`);
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.className = `nav-btn px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
      active ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
    }`;
  });
  document.querySelectorAll('.mob-nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.className = `mob-nav-btn flex flex-col items-center gap-0.5 py-1 font-medium ${
      active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
    }`;
  });
}
window.__switchTab = switchTab;

async function callOpenAICompatible(messages) {
  const { baseUrl, apiKey, model } = state.ai;
  if (!apiKey || !apiKey.trim()) throw new Error('NO_API_KEY');
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey.trim()}` },
    body: JSON.stringify({ model: model.trim(), messages, temperature: 0.4 }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`模型请求失败 (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

function renderSyllabus() {
  const track = getCurrentTrack();
  const subject = getCurrentSubject();
  const chapter = getCurrentChapter();

  $('track-switcher').innerHTML = EXAM_TRACKS.map(
    (t) => `<button data-track="${t.id}" class="px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
      t.id === track.id ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-400'
    }">${t.name}</button>`,
  ).join('');

  $('track-switcher').querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => {
      state.trackId = btn.dataset.track;
      const nt = getCurrentTrack();
      state.subjectId = nt.subjects[0].id;
      state.chapterId = nt.subjects[0].chapters[0].id;
      renderSyllabus();
    };
  });

  $('track-title').textContent = `${track.name} · 科目选择`;
  $('track-subtitle').textContent = track.subtitle;
  $('subject-desc').textContent = subject.description;

  $('subject-grid').innerHTML = track.subjects.map(
    (s) => `<button data-sub="${s.id}" class="p-3 rounded-xl border text-left transition ${
      s.id === subject.id ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40' : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
    }"><div class="text-xs font-bold">${s.shortName}</div><div class="text-[10px] text-slate-500 mt-1">${s.chapters.length}章 · 及格${s.passScore}/${s.fullScore}</div></button>`,
  ).join('');

  $('subject-grid').querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => {
      state.subjectId = btn.dataset.sub;
      state.chapterId = getCurrentSubject().chapters[0].id;
      renderSyllabus();
    };
  });

  $('chapter-list').innerHTML = subject.chapters.map((c) => {
    const selected = c.id === chapter.id;
    const badgeColor = c.weight === '高频核心'
      ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
      : c.weight === '重点掌握'
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    return `<div data-chap="${c.id}" class="cursor-pointer rounded-2xl border p-4 transition ${
      selected ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20 shadow-xs' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400'
    }">
      <div class="flex items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">${c.code}</span>
          <h3 class="text-sm font-bold">${c.title}</h3>
          ${c.scoreShare ? `<span class="text-[10px] text-blue-600 dark:text-blue-400 font-medium">${c.scoreShare}</span>` : ''}
        </div>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${badgeColor}">${c.weight}</span>
      </div>
      <div class="mt-2.5 space-y-1.5 text-xs">
        <p><span class="font-semibold">核心考点：</span><span class="text-slate-600 dark:text-slate-300">${c.keyPoints.join('；')}</span></p>
        <p class="rounded-lg bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5 text-amber-800 dark:text-amber-300"><span class="font-semibold">易错陷阱：</span>${c.commonTraps.join('；')}</p>
        ${c.crossExamLinks?.length ? `<div class="flex flex-wrap gap-1 pt-0.5 text-[10px] text-blue-600 dark:text-blue-400"><span>🔗 跨证互通：</span>${c.crossExamLinks.map((l) => `<span class="px-1.5 py-0.5 rounded bg-blue-100/70 dark:bg-blue-900/40">${l}</span>`).join('')}</div>` : ''}
      </div>
    </div>`;
  }).join('');

  $('chapter-list').querySelectorAll('[data-chap]').forEach((el) => {
    el.onclick = () => { state.chapterId = el.dataset.chap; renderSyllabus(); };
  });

  $('selected-chapter-summary').textContent = `${track.shortName} · ${subject.shortName} · ${chapter.code} ${chapter.title}`;

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === state.lessonMode;
    btn.className = `mode-btn p-2.5 rounded-xl border text-left text-xs transition ${
      active ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
    }`;
  });

  const activeMats = state.materials.filter((m) => m.active && m.examId === track.id && m.subjectId === subject.id);
  $('active-materials-badge').innerHTML = activeMats.length > 0
    ? activeMats.map((m) => `<div class="text-emerald-600 dark:text-emerald-400">✅ [${m.year}版] ${escapeHtml(m.title)}</div>`).join('')
    : '暂未上传本科目电子教材（将按内置完整考纲与现行规范生成 6 页互动课件）';
}

function buildStructuredOfflineLesson(track, subject, chapter, excerpt) {
  const relatedFormula = FORMULA_CARDS.find((f) =>
    f.subjectName.includes(subject.shortName.slice(0, 2)) ||
    (chapter.title.includes('网络') && f.title.includes('网络')) ||
    (chapter.title.includes('利息') && f.title.includes('利息')),
  ) || FORMULA_CARDS[0];

  const relatedQuiz = OFFLINE_QUIZ_BANK.find((q) =>
    q.exam.includes(subject.shortName.slice(0, 2)),
  ) || OFFLINE_QUIZ_BANK[0];

  const slides = [
    {
      tag: '第1页 · 考情导图',
      title: `${chapter.code} ${chapter.title}`,
      bullets: [
        `所属科目：${track.name} — ${subject.name}（满分 ${subject.fullScore} / 及格 ${subject.passScore}）`,
        `考频与分值：${chapter.weight}（${chapter.scoreShare || '核心必考'}）`,
        `本章学习主线：共 ${chapter.keyPoints.length} 大核心考点 + ${chapter.commonTraps.length} 个高频丢分陷阱`,
        chapter.crossExamLinks?.length ? `跨证联动：与 ${chapter.crossExamLinks.join('、')} 高度重叠，学一次顶多证` : '学习策略：先搭框架，再抓关键词与计算步骤',
      ],
      whiteboard: `【本章学习路径】\n1. 听懂概念与责任主体\n2. 掌握白板推导/规范口径\n3. 死磕易错数字与陷阱\n4. 完成随堂真题实战检验`,
      dialogues: [
        { role: 'teacher', name: 'AI 建工名师', content: `同学们好！今天我们攻克【${subject.shortName}】的「${chapter.code} ${chapter.title}」。这一章属于${chapter.weight}，占分约 ${chapter.scoreShare || '15-20分'}，拿下它就离通关近一大步。` },
        { role: 'classmate', name: 'AI 考友（小李）', content: '老师，我平时上班忙，看教材太厚抓不住重点，这一章考试最常考哪几个点？' },
        { role: 'assistant', name: 'AI 助教', content: `已为你把本章提炼成 ${chapter.keyPoints.length} 个必考模块，请点「下一页」或点击右上角「自动连播」开始听课！` },
      ],
    },
    {
      tag: '第2页 · 核心精讲(上)',
      title: '必拿分核心考点深度拆解',
      bullets: chapter.keyPoints.slice(0, 3).map((k, i) => `考点 ${i + 1}：${k}`),
      whiteboard: excerpt
        ? `【已关联你的电子教材原文摘录】\n${excerpt.slice(0, 360)}...`
        : `【名师提炼要点】\n${chapter.keyPoints.map((k, i) => `▸ (${i + 1}) ${k}`).join('\n')}`,
      dialogues: [
        { role: 'teacher', name: 'AI 建工名师', content: `我们逐条来看本章最核心的考点：首先是「${chapter.keyPoints[0]}」，这是历年单选、多选甚至案例题的命题母题。` },
        { role: 'assistant', name: 'AI 助教', content: '💡 备考提示：看这部分时，务必把“谁审批、谁签字、几天内完成、哪些费用不能竞争”这四类关键词圈出来记忆。' },
        { role: 'classmate', name: 'AI 考友（小李）', content: `明白！那「${chapter.keyPoints[1] || chapter.keyPoints[0]}」在考试里一般怎么出题呢？` },
      ],
    },
    {
      tag: '第3页 · 核心精讲(下)',
      title: '进阶考点与规范条文对比',
      bullets: (chapter.keyPoints.slice(2).length > 0 ? chapter.keyPoints.slice(2) : chapter.keyPoints).map((k, i) => `要点 ${i + 1}：${k}`),
      whiteboard: `【高频时间节点速记对照】\n• 5 日：招标文件发售最少天数 / 最高限价投诉\n• 7 天：开工通知 / 预付款审查 / 计量复核\n• 14 天：变更估价 / 进度款支付\n• 28 天：索赔意向 / 索赔报告 / 竣工结算`,
      dialogues: [
        { role: 'teacher', name: 'AI 建工名师', content: '很多考友做不对题，不是没看过书，而是把相近的天数和主体记混了。白板上我列出了最常串门的 4 个时间节点，务必对比记忆。' },
        { role: 'classmate', name: 'AI 考友（小李）', content: '确实！7天、14天、28天每次做多选题都犹豫，按“通知7、进度变更14、索赔结算28”记一下子就清楚了！' },
      ],
    },
    {
      tag: '第4页 · 白板推导',
      title: `实战公式与步骤演算：${relatedFormula.title}`,
      bullets: [`核心公式：${relatedFormula.formula}`, relatedFormula.mnemonic, relatedFormula.trap],
      whiteboard: `【白板演算示范】\n公式：${relatedFormula.formula}\n\n解题三步法：\nStep 1：先审清题干单位、计息周期或暂列金额扣除口径\nStep 2：列出标准计算式（主观题列对公式就给一半步骤分！）\nStep 3：代入数值并核对规费/税金或总时差边界`,
      dialogues: [
        { role: 'teacher', name: 'AI 建工名师', content: `我们把镜头切到白板，演练一下最容易丢分的计算逻辑——${relatedFormula.title}。记住口诀：${relatedFormula.mnemonic}` },
        { role: 'assistant', name: 'AI 助教', content: `⚠️ 阅卷提醒：${relatedFormula.trap} 在案例大题中，一定要把每一步列式写清楚，不要只写最终得数！` },
      ],
    },
    {
      tag: '第5页 · 避坑指南',
      title: '考官最爱埋的雷：高频易错陷阱',
      bullets: chapter.commonTraps.map((t, i) => `🚨 陷阱 ${i + 1}：${t}`),
      whiteboard: `【案例挑错万能答题模板】\n1. 不妥之处：直接抄题干中的错误做法（简明扼要）\n2. 正确做法：写出规范要求的正确主体/天数/程序\n3. 规范依据：点出关键词（如“不得委托”“须专家论证”）`,
      dialogues: [
        { role: 'classmate', name: 'AI 考友（小李）', content: `老师，我之前做题就踩过「${chapter.commonTraps[0]}」这个坑，有没有不容易忘的方法？` },
        { role: 'teacher', name: 'AI 建工名师', content: '最好的防踩坑方法就是先做一遍错题再复盘！另外，点击右上角「⚙️ 模型与备份」填入免费的智谱 glm-4-flash 或 DeepSeek API Key，我可以针对你上传的最新版 PDF 教材逐段为你生成定制深度课件并实时回答你的追问！' },
      ],
    },
    {
      tag: '第6页 · 随堂测验',
      title: '随堂真题实战检验（点击选项作答）',
      bullets: ['做完本道随堂真题并核对解析，才算真正吃透本节！'],
      quiz: relatedQuiz,
      dialogues: [
        { role: 'teacher', name: 'AI 建工名师', content: '学完马上练！请直接在左侧幻灯片点击你认为正确的选项，系统会立即判分并给出完整解析。' },
        { role: 'assistant', name: 'AI 助教', content: '如果做错了会自动收入你的「个人错题本」，考前冲刺时一键集中消灭！' },
      ],
    },
  ];

  return {
    id: `lesson-${Date.now()}`,
    title: `${track.shortName} · ${subject.shortName} · ${chapter.code} ${chapter.title}`,
    meta: `6页结构化离线精讲课 · ${new Date().toLocaleString()}`,
    createdAt: new Date().toISOString(),
    slides,
  };
}

function normalizeLesson(lesson) {
  if (!lesson) return null;
  if (Array.isArray(lesson.slides) && lesson.slides.length > 0) return lesson;
  const segs = Array.isArray(lesson.segments) ? lesson.segments : [];
  return {
    ...lesson,
    slides: [
      {
        tag: '精讲笔记',
        title: lesson.title,
        bullets: segs.map((s) => `${s.title || s.name}：${String(s.content || '').slice(0, 80)}`),
        whiteboard: '',
        dialogues: segs.map((s) => ({ role: s.role || 'teacher', name: s.name || 'AI 建工名师', content: s.content || '' })),
      },
    ],
  };
}

async function generateLesson(customPromptOverride = null) {
  const track = getCurrentTrack();
  const subject = getCurrentSubject();
  const chapter = getCurrentChapter();
  const btn = $('btn-generate-lesson');
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ 正在编排 6 页幻灯片与多智能体课堂...';

  const activeMats = state.materials.filter((m) => m.active && m.examId === track.id && m.subjectId === subject.id);
  const excerpt = searchRelevantMaterialContext(activeMats, [chapter.title, ...chapter.keyPoints]);

  try {
    let lesson;
    if (!state.ai.apiKey?.trim()) {
      lesson = buildStructuredOfflineLesson(track, subject, chapter, excerpt);
      showToast('已生成 6 页完整结构化互动课（填入免费 API Key 可解锁 AI 动态深度定制）');
    } else {
      const modeName = state.lessonMode === 'case-drill'
        ? '案例计算实战课（重点放 2 页白板数值推导 + 1 页案例踩分点）'
        : state.lessonMode === 'sprint-review'
          ? '考前冲刺口诀课（重点放数字天数对比、顺口溜口诀与易错雷区）'
          : '系统精讲课（考情导图 + 核心考点拆解 + 白板推导 + 避坑指南 + 随堂真题）';

      const sysPrompt = `你是国家一级造价工程师/监理工程师多智能体互动课堂总导演（OpenMAIC 风格）。
请严格生成 6 页高质量结构化幻灯片课件，每页包含幻灯片要点、白板推导/对比内容，以及【AI 建工名师】【AI 助教】【AI 考友】三角色互动对话；第 6 页包含一道高质量随堂真题（quiz）。
你必须且仅返回如下 JSON（不要输出多余解释）：
{
  "slides": [
    {
      "tag": "第1页 · 考情导图",
      "title": "页面标题",
      "bullets": ["核心要点1", "核心要点2", "核心要点3"],
      "whiteboard": "白板公式/分步推导/对比表格（纯文本排版）",
      "dialogues": [
        {"role": "teacher", "name": "AI 建工名师", "content": "精讲内容"},
        {"role": "classmate", "name": "AI 考友", "content": "实战疑问"},
        {"role": "assistant", "name": "AI 助教", "content": "规范依据或踩分提醒"}
      ]
    }
  ]
}
注意：第 6 页可额外加 "quiz": {"exam":"科目","question":"题干","options":["A. ...","B. ...","C. ...","D. ..."],"answer":0,"explanation":"详细解析"}。`;

      const userPrompt = customPromptOverride || [
        `考试与科目：${track.name} - ${subject.name}`,
        `章节：${chapter.code} ${chapter.title}（${chapter.weight}，${chapter.scoreShare || ''}）`,
        `核心考点：${chapter.keyPoints.join('；')}`,
        `高频易错陷阱：${chapter.commonTraps.join('；')}`,
        `授课模式：${modeName}`,
        $('custom-focus').value.trim() ? `考生补充要求：${$('custom-focus').value.trim()}` : '',
        excerpt ? `已上传最新教材原文参考：\n${excerpt}` : '',
      ].filter(Boolean).join('\n');

      const raw = await callOpenAICompatible([
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ]);

      let slides = [];
      try {
        const match = raw.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(match ? match[0] : raw);
        slides = Array.isArray(parsed.slides) && parsed.slides.length > 0 ? parsed.slides : [];
      } catch {
        slides = [];
      }

      if (slides.length === 0) {
        lesson = buildStructuredOfflineLesson(track, subject, chapter, excerpt);
      } else {
        lesson = {
          id: `lesson-${Date.now()}`,
          title: customPromptOverride ? `专题推导 · ${track.shortName}` : `${track.shortName} · ${subject.shortName} · ${chapter.code} ${chapter.title}`,
          meta: `${state.ai.model} 生成 · ${slides.length}页 · ${new Date().toLocaleString()}`,
          createdAt: new Date().toISOString(),
          slides,
        };
      }
      showToast(`AI 已为你生成 ${lesson.slides.length} 页多智能体互动课！`);
    }

    await dbStore.saveLesson(lesson);
    state.lessons = (await dbStore.listLessons()).map(normalizeLesson);
    state.activeLesson = lesson;
    state.slideIndex = 0;
    stopTTS();
    renderClassroom();
    switchTab('classroom');
  } catch (err) {
    showToast(err.message || '生成课堂失败');
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function renderClassroom() {
  const lesson = normalizeLesson(state.activeLesson);
  state.activeLesson = lesson;

  if (lesson && lesson.slides.length > 0) {
    if (state.slideIndex >= lesson.slides.length) state.slideIndex = 0;
    if (state.slideIndex < 0) state.slideIndex = 0;
    const slide = lesson.slides[state.slideIndex];

    $('classroom-title').textContent = lesson.title;
    $('classroom-meta').textContent = lesson.meta;
    $('slide-counter').textContent = `${state.slideIndex + 1} / ${lesson.slides.length}`;

    $('slide-stage').innerHTML = `
      <div>
        <div class="flex items-center justify-between gap-2 mb-3">
          <span class="px-2.5 py-1 rounded-full bg-blue-600/10 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">${escapeHtml(slide.tag || `第 ${state.slideIndex + 1} 页`)}</span>
          <span class="text-[11px] text-slate-400">OpenMAIC 建工互动课件</span>
        </div>
        <h3 class="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">${escapeHtml(slide.title)}</h3>
        ${
          slide.bullets?.length
            ? `<ul class="mt-4 space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                ${slide.bullets.map((b) => `<li class="flex items-start gap-2"><span class="text-blue-600 font-bold mt-0.5">▪</span><span>${escapeHtml(b)}</span></li>`).join('')}
              </ul>`
            : ''
        }
        ${
          slide.whiteboard
            ? `<div class="mt-4 rounded-xl bg-slate-900 text-emerald-300 dark:bg-black/70 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap border border-slate-700 shadow-inner">${escapeHtml(slide.whiteboard)}</div>`
            : ''
        }
        ${
          slide.quiz
            ? `<div id="slide-quiz-area" class="mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 p-4 text-xs space-y-2.5">
                <div class="font-bold text-sm text-slate-900 dark:text-white">📝 ${escapeHtml(slide.quiz.question)}</div>
                <div class="space-y-1.5">
                  ${(slide.quiz.options || []).map((opt, idx) => `<button data-slide-opt="${idx}" class="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 transition">${escapeHtml(opt)}</button>`).join('')}
                </div>
                <div id="slide-quiz-feedback" class="hidden rounded-lg p-2.5"></div>
              </div>`
            : ''
        }
      </div>
      <div class="mt-5 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between text-[11px] text-slate-400">
        <span>提示：点击「🔊 自动连播」可边听语音边自动翻页</span>
        <span>${state.slideIndex + 1} / ${lesson.slides.length}</span>
      </div>`;

    if (slide.quiz) {
      const q = slide.quiz;
      $('slide-quiz-area')?.querySelectorAll('[data-slide-opt]').forEach((btn) => {
        btn.onclick = async () => {
          const picked = Number(btn.dataset.slideOpt);
          const correct = picked === Number(q.answer);
          const fb = $('slide-quiz-feedback');
          fb.classList.remove('hidden');
          fb.className = `rounded-lg p-2.5 text-xs ${correct ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'}`;
          fb.innerHTML = `<div class="font-bold mb-1">${correct ? '✅ 回答正确！掌握得很扎实' : '❌ 答错了，已自动收入你的个人错题本'}</div><div>${escapeHtml(q.explanation)}</div>`;
          if (!correct) {
            await dbStore.saveMistake({
              id: `slide-q-${Date.now()}`,
              type: q.exam || '随堂测验',
              question: q.question,
              note: `正确答案：${(q.options || [])[q.answer] || ''}。解析：${q.explanation}`,
              createdAt: new Date().toISOString(),
            });
            state.mistakes = await dbStore.listMistakes();
            renderMistakes();
          }
        };
      });
    }

    $('slide-dots').innerHTML = lesson.slides
      .map(
        (s, idx) => `<button data-goto-slide="${idx}" class="px-2.5 py-1 rounded-lg text-[11px] font-medium transition border ${
          idx === state.slideIndex
            ? 'bg-blue-600 text-white border-blue-600'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
        }">${idx + 1}. ${escapeHtml((s.tag || s.title).replace(/^第\d+页\s*·?\s*/, '').slice(0, 8))}</button>`,
      )
      .join('');

    $('slide-dots').querySelectorAll('[data-goto-slide]').forEach((b) => {
      b.onclick = () => {
        stopTTS();
        state.slideIndex = Number(b.dataset.gotoSlide);
        renderClassroom();
      };
    });

    const dialogues = Array.isArray(slide.dialogues) ? slide.dialogues : [];
    $('classroom-stream').innerHTML = dialogues
      .map((seg) => {
        const isUser = seg.role === 'user';
        const isTeacher = seg.role === 'teacher';
        const isAssistant = seg.role === 'assistant';
        const icon = isUser ? '🙋' : isTeacher ? '👨‍🏫' : isAssistant ? '🧑‍🏫' : '🧑‍🎓';
        const boxClass = isUser
          ? 'bg-blue-600 text-white ml-6'
          : isTeacher
            ? 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700'
            : isAssistant
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60'
              : 'bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60';
        return `<div class="rounded-xl p-3 text-xs leading-relaxed ${boxClass}">
          <div class="font-bold mb-1">${icon} ${escapeHtml(seg.name)}</div>
          <div class="whitespace-pre-wrap">${escapeHtml(seg.content)}</div>
        </div>`;
      })
      .join('');
  }

  $('lesson-history-list').innerHTML = state.lessons.length === 0
    ? '<p class="text-slate-400">暂无历史课程记录</p>'
    : state.lessons.map((l) => `
      <div class="flex items-center justify-between gap-2 p-2 rounded-xl border ${
        state.activeLesson?.id === l.id ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-800'
      }">
        <button data-open-lesson="${l.id}" class="text-left flex-1 min-w-0">
          <div class="font-semibold truncate">${escapeHtml(l.title)}</div>
          <div class="text-[10px] text-slate-400 mt-0.5">${escapeHtml(l.meta)}</div>
        </button>
        <button data-del-lesson="${l.id}" class="text-slate-400 hover:text-rose-500 px-1">🗑️</button>
      </div>`).join('');

  $('lesson-history-list').querySelectorAll('[data-open-lesson]').forEach((b) => {
    b.onclick = () => {
      stopTTS();
      state.activeLesson = state.lessons.find((x) => x.id === b.dataset.openLesson) || null;
      state.slideIndex = 0;
      renderClassroom();
    };
  });
  $('lesson-history-list').querySelectorAll('[data-del-lesson]').forEach((b) => {
    b.onclick = async () => {
      await dbStore.deleteLesson(b.dataset.delLesson);
      state.lessons = (await dbStore.listLessons()).map(normalizeLesson);
      if (state.activeLesson?.id === b.dataset.delLesson) {
        state.activeLesson = state.lessons[0] || null;
        state.slideIndex = 0;
      }
      renderClassroom();
    };
  });
}

function stopTTS() {
  state.autoPlaying = false;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function speakSlideAndContinue(idx) {
  const lesson = state.activeLesson;
  if (!lesson || !lesson.slides?.[idx]) {
    state.autoPlaying = false;
    return;
  }
  if (!('speechSynthesis' in window)) return showToast('当前浏览器不支持语音播报');

  state.slideIndex = idx;
  renderClassroom();

  const slide = lesson.slides[idx];
  const rate = Number($('tts-rate').value) || 1;
  const scriptParts = [
    `${slide.title}。`,
    ...(slide.dialogues || []).map((d) => `${d.name}说：${d.content}`),
  ];
  const utter = new SpeechSynthesisUtterance(scriptParts.join(' '));
  utter.lang = 'zh-CN';
  utter.rate = rate;
  utter.onend = () => {
    if (state.autoPlaying && idx + 1 < lesson.slides.length) {
      speakSlideAndContinue(idx + 1);
    } else if (state.autoPlaying) {
      state.autoPlaying = false;
      showToast('本节课语音播放完毕！');
    }
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

async function handleClassroomQA() {
  const input = $('classroom-qa-input');
  const q = input.value.trim();
  if (!q) return;
  if (!state.activeLesson) return showToast('请先从同步课纲生成或打开一节课');
  input.value = '';

  const slide = state.activeLesson.slides[state.slideIndex];
  slide.dialogues = slide.dialogues || [];
  slide.dialogues.push({ role: 'user', name: '我', content: q });
  renderClassroom();

  try {
    const contextText = `幻灯片标题：${slide.title}\n要点：${(slide.bullets || []).join('；')}\n白板：${slide.whiteboard || ''}`;
    const ans = await callOpenAICompatible([
      { role: 'system', content: '你是资深一级造价和监理工程师考证名师，请直接、简明、精准地回答考生针对当前幻灯片的提问，必要时给出记忆口诀或规范依据。' },
      { role: 'user', content: `当前课程：${state.activeLesson.title}\n当前页内容：\n${contextText}\n\n考生提问：${q}` },
    ]);
    slide.dialogues.push({ role: 'teacher', name: 'AI 建工名师', content: ans });
    await dbStore.saveLesson(state.activeLesson);
    renderClassroom();
  } catch (err) {
    const tip = err.message === 'NO_API_KEY'
      ? '请先点击右上角「⚙️ 模型与备份」填入免费智谱 glm-4-flash 或 DeepSeek API Key，即可解锁课中实时答疑。'
      : err.message;
    slide.dialogues.push({ role: 'assistant', name: '系统提示', content: tip });
    renderClassroom();
  }
}

function syncMaterialSubjectOptions() {
  const examId = $('mat-exam').value || EXAM_TRACKS[0].id;
  const track = EXAM_TRACKS.find((t) => t.id === examId) || EXAM_TRACKS[0];
  $('mat-subject').innerHTML = track.subjects.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
}

function renderMaterials() {
  $('mat-count').textContent = String(state.materials.length);
  $('materials-list').innerHTML = state.materials.length === 0
    ? '<div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-400">尚未上传电子教材，你可以先用内置完整考纲上课，有新版 PDF/TXT 教材时随时上传更新。</div>'
    : state.materials.map((m) => {
        const track = EXAM_TRACKS.find((t) => t.id === m.examId);
        const sub = track?.subjects.find((s) => s.id === m.subjectId);
        return `<div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="flex flex-wrap gap-1.5 items-center">
                <span class="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-semibold">${escapeHtml(m.year)}版</span>
                <span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">${escapeHtml(m.category)}</span>
                <span class="text-slate-400">${track?.shortName || ''} · ${sub?.shortName || ''}</span>
              </div>
              <div class="text-sm font-bold mt-1.5">${escapeHtml(m.title)}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">原文件：${escapeHtml(m.fileName)} · 已提取 ${m.text?.length || 0} 字</div>
            </div>
            <div class="flex items-center gap-1.5">
              <button data-toggle-mat="${m.id}" class="px-2.5 py-1 rounded-lg text-[11px] font-medium ${m.active ? 'bg-emerald-600 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-500'}">${m.active ? '生效中' : '已停用'}</button>
              <button data-del-mat="${m.id}" class="px-2 py-1 rounded-lg text-slate-400 hover:text-rose-500">🗑️</button>
            </div>
          </div>
          ${m.text ? `<p class="mt-2 line-clamp-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2 text-[11px] text-slate-500">${escapeHtml(m.text.slice(0, 180))}</p>` : ''}
        </div>`;
      }).join('');

  $('materials-list').querySelectorAll('[data-toggle-mat]').forEach((b) => {
    b.onclick = async () => {
      const target = state.materials.find((x) => x.id === b.dataset.toggleMat);
      if (!target) return;
      target.active = !target.active;
      await dbStore.saveMaterial(target);
      state.materials = await dbStore.listMaterials();
      renderMaterials(); renderSyllabus();
      showToast(target.active ? '已启用该版本教材' : '已停用该版本教材');
    };
  });
  $('materials-list').querySelectorAll('[data-del-mat]').forEach((b) => {
    b.onclick = async () => {
      await dbStore.deleteMaterial(b.dataset.delMat);
      state.materials = await dbStore.listMaterials();
      renderMaterials(); renderSyllabus();
      showToast('已删除教材');
    };
  });
}

async function handleMaterialFileSelected(file) {
  const prog = $('mat-progress');
  prog.classList.remove('hidden');
  prog.textContent = '正在浏览器本地解析文件...';
  try {
    const { text, pageCount } = await extractFileTextInBrowser(file, (cur, total) => {
      prog.textContent = `正在解析 PDF 文本：第 ${cur} / ${total} 页...`;
    });
    const record = {
      id: `mat-${Date.now()}`,
      examId: $('mat-exam').value,
      subjectId: $('mat-subject').value,
      year: $('mat-year').value.trim() || '2026',
      category: $('mat-category').value,
      title: $('mat-title').value.trim() || file.name.replace(/\.[^.]+$/, ''),
      fileName: file.name,
      pageCount,
      text,
      active: true,
      uploadedAt: new Date().toISOString(),
    };
    await dbStore.saveMaterial(record);
    state.materials = await dbStore.listMaterials();
    $('mat-title').value = '';
    $('mat-file').value = '';
    renderMaterials(); renderSyllabus();
    showToast(`入库成功！已提取 ${text.length} 字`);
  } catch (err) {
    showToast(err.message || '解析文件失败');
  } finally {
    prog.classList.add('hidden');
  }
}

function initCasePresets() {
  const loadPreset = (p) => {
    $('case-bg').value = p.background;
    $('case-q').value = p.question;
    $('case-points').value = String(p.points);
    $('case-rubric').value = p.scoringPoints.join('\n');
    $('case-grade-result').innerHTML = '<p class="text-slate-400">作答后点击提交，查看逐条踩分点评分报告。</p>';
  };

  $('case-preset-btns').innerHTML = CASE_PRACTICE_PRESETS.map(
    (p) => `<button data-preset="${p.id}" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] hover:border-blue-500">${p.subjectName}</button>`,
  ).join('') + `<button id="btn-case-custom" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] hover:border-blue-500">清空自定义</button>`;

  $('case-preset-btns').querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => { const p = CASE_PRACTICE_PRESETS.find((x) => x.id === b.dataset.preset); if (p) loadPreset(p); };
  });
  $('btn-case-custom').onclick = () => {
    $('case-bg').value = ''; $('case-q').value = ''; $('case-rubric').value = ''; $('case-answer').value = '';
  };
  loadPreset(CASE_PRACTICE_PRESETS[0]);
}

async function handleGradeCase() {
  const q = $('case-q').value.trim();
  const ans = $('case-answer').value.trim();
  const fullMarks = Number($('case-points').value) || 20;
  if (!q || !ans) return showToast('请先填写设问和你的作答内容');

  const btn = $('btn-grade-case');
  btn.disabled = true;
  btn.textContent = '⏳ 阅卷专家正在逐条核对踩分点...';

  try {
    const raw = await callOpenAICompatible([
      {
        role: 'system',
        content: `你是国家一级造价工程师/监理工程师案例题阅卷专家。请严格按“踩分点、计算列式步骤、挑错题必须写明不妥之处与正确做法”批改，仅返回如下 JSON：
{"score":0,"summary":"总体点评","pointEvaluations":[{"point":"踩分点","status":"matched|partial|missed","feedback":"扣分或得分原因"}],"missingKeywords":["漏答关键词"],"modelAnswer":"高分标准示范"}`,
      },
      {
        role: 'user',
        content: `满分：${fullMarks}分\n背景：${$('case-bg').value}\n设问：${q}\n参考踩分点：\n${$('case-rubric').value || '请按国家现行规范自动拆解'}\n\n考生作答：\n${ans}`,
      },
    ]);

    const match = raw.match(/\{[\s\S]*\}/);
    const r = JSON.parse(match ? match[0] : raw);
    const score = Math.max(0, Math.min(fullMarks, Math.round(Number(r.score || 0))));

    $('case-grade-result').innerHTML = `
      <div class="space-y-3">
        <div class="rounded-xl bg-blue-50 dark:bg-blue-950/40 p-4 flex items-center justify-between">
          <div><div class="text-slate-500">预估得分</div><div class="text-2xl font-bold text-blue-600 dark:text-blue-400">${score} <span class="text-xs font-normal text-slate-500">/ ${fullMarks} 分</span></div></div>
          <span class="px-3 py-1 rounded-full bg-white dark:bg-slate-900 font-semibold">得分率 ${Math.round((score / fullMarks) * 100)}%</span>
        </div>
        <div class="rounded-xl border border-slate-200 dark:border-slate-700 p-3"><div class="font-bold mb-1">总体点评</div><p class="text-slate-600 dark:text-slate-300">${escapeHtml(r.summary)}</p></div>
        ${r.missingKeywords?.length ? `<div><div class="font-bold text-rose-600 mb-1">漏答关键采分词</div><div class="flex flex-wrap gap-1">${r.missingKeywords.map((k) => `<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">${escapeHtml(k)}</span>`).join('')}</div></div>` : ''}
        ${r.pointEvaluations?.length ? `<div class="space-y-2"><div class="font-bold">逐条踩分点核对</div>${r.pointEvaluations.map((ev) => `<div class="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5"><div class="font-semibold">${ev.status === 'matched' ? '✅' : ev.status === 'partial' ? '⚠️' : '❌'} ${escapeHtml(ev.point)}</div><p class="text-slate-500 mt-1">${escapeHtml(ev.feedback)}</p></div>`).join('')}</div>` : ''}
        ${r.modelAnswer ? `<div class="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3"><div class="font-bold text-emerald-700 dark:text-emerald-400 mb-1">高分标准示范</div><div class="whitespace-pre-wrap">${escapeHtml(r.modelAnswer)}</div></div>` : ''}
        <button id="btn-save-case-mistake" class="w-full py-2 rounded-xl border border-rose-300 text-rose-600 font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30">📕 收入个人错题本</button>
      </div>`;

    $('btn-save-case-mistake').onclick = async () => {
      await dbStore.saveMistake({ id: `m-${Date.now()}`, type: '案例题', question: q, note: `得分 ${score}/${fullMarks}。${r.summary}`, createdAt: new Date().toISOString() });
      state.mistakes = await dbStore.listMistakes();
      renderMistakes();
      showToast('已收入个人错题本');
    };
  } catch (err) {
    const tip = err.message === 'NO_API_KEY'
      ? '请先点击右上角「⚙️ 模型与备份」填入免费智谱 glm-4-flash 或 DeepSeek API Key，即可解锁案例题踩分点批改。'
      : err.message;
    $('case-grade-result').innerHTML = `<div class="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 text-amber-800 dark:text-amber-300">${escapeHtml(tip)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = '🎯 提交并按国家阅卷标准批改';
  }
}

function renderOfflineQuiz() {
  const q = OFFLINE_QUIZ_BANK[state.quizIndex % OFFLINE_QUIZ_BANK.length];
  state.quizAnswered = false;
  $('offline-quiz-box').innerHTML = `
    <div class="text-xs">
      <div class="flex items-center justify-between">
        <span class="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-medium">${q.exam}</span>
        <span class="text-[11px] text-slate-400">第 ${(state.quizIndex % OFFLINE_QUIZ_BANK.length) + 1} / ${OFFLINE_QUIZ_BANK.length} 题</span>
      </div>
      <p class="mt-2 text-sm font-semibold leading-relaxed">${q.question}</p>
      <div class="mt-3 space-y-2" id="quiz-options">
        ${q.options.map((opt, idx) => `<button data-opt="${idx}" class="w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 transition">${opt}</button>`).join('')}
      </div>
      <div id="quiz-explain" class="hidden mt-3 rounded-xl p-3"></div>
    </div>`;

  $('quiz-options').querySelectorAll('button').forEach((btn) => {
    btn.onclick = async () => {
      if (state.quizAnswered) return;
      state.quizAnswered = true;
      const picked = Number(btn.dataset.opt);
      const correct = picked === q.answer;
      btn.classList.add(correct ? 'bg-emerald-50' : 'bg-rose-50', correct ? 'border-emerald-500' : 'border-rose-500');
      const exp = $('quiz-explain');
      exp.classList.remove('hidden');
      exp.className = `mt-3 rounded-xl p-3 text-xs ${correct ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'}`;
      exp.innerHTML = `<div class="font-bold mb-1">${correct ? '✅ 回答正确！' : '❌ 答错了，已自动加入错题本'}</div><div>${q.explanation}</div>`;
      if (!correct) {
        await dbStore.saveMistake({ id: `quiz-${q.id}`, type: q.exam, question: q.question, note: `正确答案：${q.options[q.answer]}。解析：${q.explanation}`, createdAt: new Date().toISOString() });
        state.mistakes = await dbStore.listMistakes();
        renderMistakes();
      }
    };
  });
}

function renderMistakes() {
  $('mistake-count').textContent = String(state.mistakes.length);
  $('mistake-list').innerHTML = state.mistakes.length === 0
    ? '<p class="text-slate-400">暂无错题，保持加油！</p>'
    : state.mistakes.map((m) => `
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex justify-between gap-2">
        <div>
          <span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[10px]">${escapeHtml(m.type)}</span>
          <div class="font-semibold mt-1">${escapeHtml(m.question)}</div>
          <div class="text-slate-500 mt-1">${escapeHtml(m.note)}</div>
        </div>
        <button data-del-mistake="${m.id}" class="text-slate-400 hover:text-emerald-600 shrink-0 text-[11px]">✓ 已掌握</button>
      </div>`).join('');

  $('mistake-list').querySelectorAll('[data-del-mistake]').forEach((b) => {
    b.onclick = async () => {
      await dbStore.deleteMistake(b.dataset.delMistake);
      state.mistakes = await dbStore.listMistakes();
      renderMistakes();
      showToast('已移出错题本');
    };
  });
}

function renderFormulasAndDays() {
  $('formula-grid').innerHTML = FORMULA_CARDS.map((f) => `
    <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between text-xs">
      <div>
        <span class="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 text-[10px] font-medium">${f.subjectName}</span>
        <h3 class="text-sm font-bold mt-2">${f.title}</h3>
        <div class="mt-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono font-semibold">${f.formula}</div>
        <p class="mt-2 leading-relaxed">${f.mnemonic}</p>
        <p class="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">${f.trap}</p>
      </div>
      <button data-formula-lesson="${f.id}" class="mt-3 w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 font-medium">🎙️ 生成本公式 6 页推导微课</button>
    </div>`).join('');

  $('formula-grid').querySelectorAll('[data-formula-lesson]').forEach((b) => {
    b.onclick = () => {
      const f = FORMULA_CARDS.find((x) => x.id === b.dataset.formulaLesson);
      if (f) void generateLesson(`请围绕【${f.subjectName} - ${f.title}】生成 6 页专题计算推导互动课。核心公式：${f.formula}。请用白板一步步演示 2 道贴近一级造价/监理真题的数值计算，并重点拆解易错点：${f.trap}`);
    };
  });

  $('days-table-body').innerHTML = DAY_COMPARISON_ITEMS.map((d) => `
    <tr>
      <td class="py-2.5 pr-3 font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">${d.days}</td>
      <td class="py-2.5 pr-3">${d.scenario}</td>
      <td class="py-2.5 pr-3 text-slate-500 whitespace-nowrap">${d.scope}</td>
      <td class="py-2.5 text-slate-500">${d.note}</td>
    </tr>`).join('');
}

function syncSettingsUI() {
  $('set-provider').innerHTML = PROVIDER_PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
  $('set-provider').value = state.ai.providerId || 'glm';
  $('set-baseurl').value = state.ai.baseUrl || '';
  $('set-model').value = state.ai.model || '';
  $('set-apikey').value = state.ai.apiKey || '';
  $('api-status-dot').className = `w-2 h-2 rounded-full ${state.ai.apiKey?.trim() ? 'bg-emerald-400' : 'bg-amber-400'}`;
}

async function bootstrap() {
  if (localStorage.getItem('exam_theme') === 'dark') document.documentElement.classList.add('dark');
  $('btn-theme').onclick = () => {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('exam_theme', isDark ? 'dark' : 'light');
  };

  document.querySelectorAll('.nav-btn, .mob-nav-btn').forEach((btn) => { btn.onclick = () => switchTab(btn.dataset.tab); });
  document.querySelectorAll('.mode-btn').forEach((btn) => { btn.onclick = () => { state.lessonMode = btn.dataset.mode; renderSyllabus(); }; });

  $('btn-generate-lesson').onclick = () => void generateLesson();
  $('btn-slide-prev').onclick = () => {
    stopTTS();
    if (state.activeLesson && state.slideIndex > 0) {
      state.slideIndex -= 1;
      renderClassroom();
    }
  };
  $('btn-slide-next').onclick = () => {
    stopTTS();
    if (state.activeLesson && state.slideIndex + 1 < state.activeLesson.slides.length) {
      state.slideIndex += 1;
      renderClassroom();
    }
  };
  $('btn-tts-play').onclick = () => {
    if (!state.activeLesson) return showToast('请先打开一节课程');
    state.autoPlaying = true;
    showToast('开始自动连播（读完自动翻下一页）');
    speakSlideAndContinue(state.slideIndex);
  };
  $('btn-tts-stop').onclick = () => {
    stopTTS();
    showToast('已停止语音播报');
  };
  $('btn-classroom-qa').onclick = () => void handleClassroomQA();
  $('classroom-qa-input').onkeydown = (e) => { if (e.key === 'Enter') void handleClassroomQA(); };

  $('mat-exam').innerHTML = EXAM_TRACKS.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
  $('mat-exam').onchange = syncMaterialSubjectOptions;
  syncMaterialSubjectOptions();
  $('btn-upload-mat').onclick = () => $('mat-file').click();
  $('mat-file').onchange = (e) => { const f = e.target.files?.[0]; if (f) void handleMaterialFileSelected(f); };

  initCasePresets();
  $('btn-grade-case').onclick = () => void handleGradeCase();

  $('btn-next-quiz').onclick = () => { state.quizIndex += 1; renderOfflineQuiz(); };

  syncSettingsUI();
  $('btn-open-settings').onclick = () => { syncSettingsUI(); $('settings-modal').classList.remove('hidden'); };
  $('btn-close-settings').onclick = () => $('settings-modal').classList.add('hidden');
  $('set-provider').onchange = () => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === $('set-provider').value);
    if (preset && preset.id !== 'custom') {
      $('set-baseurl').value = preset.baseUrl;
      $('set-model').value = preset.defaultModel;
    }
  };
  $('btn-save-settings').onclick = () => {
    state.ai = {
      providerId: $('set-provider').value,
      baseUrl: $('set-baseurl').value.trim(),
      model: $('set-model').value.trim(),
      apiKey: $('set-apikey').value.trim(),
    };
    saveAISettings(state.ai);
    syncSettingsUI();
    $('settings-modal').classList.add('hidden');
    showToast('AI 模型配置已保存！');
  };

  $('btn-export-backup').onclick = async () => {
    const data = await dbStore.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `建工备考备份-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('已导出备份文件');
  };
  $('btn-import-backup').onclick = () => $('input-import-backup').click();
  $('input-import-backup').onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const payload = JSON.parse(await f.text());
      await dbStore.importAll(payload);
      state.materials = await dbStore.listMaterials();
      state.lessons = (await dbStore.listLessons()).map(normalizeLesson);
      state.mistakes = await dbStore.listMistakes();
      renderSyllabus(); renderClassroom(); renderMaterials(); renderMistakes();
      showToast('备份导入成功！');
    } catch {
      showToast('导入失败，请确认是有效的 JSON 备份文件');
    }
  };

  state.materials = await dbStore.listMaterials();
  state.lessons = (await dbStore.listLessons()).map(normalizeLesson);
  state.mistakes = await dbStore.listMistakes();
  state.activeLesson = state.lessons[0] || null;

  renderSyllabus();
  renderClassroom();
  renderMaterials();
  renderOfflineQuiz();
  renderMistakes();
  renderFormulasAndDays();
  switchTab('syllabus');
}

void bootstrap();
