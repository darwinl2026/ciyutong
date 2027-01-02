/**
 * 英语听写工具 - 主入口文件
 * 模块化的应用核心
 */

// 全局状态管理
const App = {
    // 当前模式：'english' 或 'chinese'
    currentMode: 'english',
    
    // 英语词库
    englishWords: [],
    englishErrors: {},
    englishSelectedWords: new Set(),
    englishSelectedErrorWords: new Set(),
    
    // 语文词库
    chineseWords: [],
    chineseErrors: {},
    chineseSelectedWords: new Set(),
    chineseSelectedErrorWords: new Set(),

    // 自定义词库（树形结构）
    englishCustomBooks: {},
    chineseCustomBooks: {},

    // 删除记录（墓碑）：记录"某个词/某条错词/某本小词库被删除"的时间，供跨设备同步识别删除
    englishDeletedWords: {},
    chineseDeletedWords: {},
    englishDeletedErrors: {},
    chineseDeletedErrors: {},
    englishDeletedBooks: {},     // 小词库墓碑：键为「名称路径」（如 四下资料/四下词组）
    chineseDeletedBooks: {},
    
    // 展开状态（用于树形UI）
    expandedFolders: {
        english: new Set(),
        chinese: new Set()
    },

    // 通用状态
    currentSession: [],
    currentIndex: 0,
    correctCount: 0,
    isDictating: false,
    autoPlayTimer: null,
    
    // 单词ID递增计数器，确保ID唯一
    nextId: 1,
    
    // 词库排序状态
    isSortedByAlpha: false,

    // 词库全选切换状态（true=高亮/已全选，false=非高亮/未全选）
    isWordAllSelected: false,

    // 错题本排序状态（true=按字母，false=按默认）
    isErrorSortedByAlpha: false,

    // 错题本全选切换状态
    isErrorAllSelected: false,

    // 临时显示单词状态（true=强制显示完整单词，false=按设置显示）
    isTempShowingWord: false,

    // 最近一次听写记录（保存原始顺序，用于导出）
    lastDictationSession: [],
    
    // 拼读练习状态
    currentPhonicsPractice: null,
    
    // 通用设置
    settings: {
        range: 'all',
        order: 'sequential',
        playCount: 2,
        intervalTime: 5,
        speechRate: 0.85,
        showMeaning: false,
        showWord: false,
        showExamples: false,
        showPinyin: false,
        inputMode: 'offline'
    }
};

// 别名访问器
Object.defineProperty(App, 'words', {
    get() { return App.currentMode === 'english' ? App.englishWords : App.chineseWords; },
    set(val) { 
        if (App.currentMode === 'english') App.englishWords = val;
        else App.chineseWords = val;
    }
});

Object.defineProperty(App, 'errors', {
    get() { return App.currentMode === 'english' ? App.englishErrors : App.chineseErrors; },
    set(val) { 
        if (App.currentMode === 'english') App.englishErrors = val;
        else App.chineseErrors = val;
    }
});

Object.defineProperty(App, 'selectedWords', {
    get() { return App.currentMode === 'english' ? App.englishSelectedWords : App.chineseSelectedWords; }
});

Object.defineProperty(App, 'selectedErrorWords', {
    get() { return App.currentMode === 'english' ? App.englishSelectedErrorWords : App.chineseSelectedErrorWords; }
});

// 墓碑访问器：按当前模式返回对应的删除记录
Object.defineProperty(App, 'deletedWords', {
    get() { return App.currentMode === 'english' ? App.englishDeletedWords : App.chineseDeletedWords; }
});

Object.defineProperty(App, 'deletedErrors', {
    get() { return App.currentMode === 'english' ? App.englishDeletedErrors : App.chineseDeletedErrors; }
});

Object.defineProperty(App, 'deletedBooks', {
    get() { return App.currentMode === 'english' ? App.englishDeletedBooks : App.chineseDeletedBooks; }
});

// ==================== 数据持久化 ====================

function saveData() {
    DataManager.save(
        App.englishWords, App.englishErrors,
        App.chineseWords, App.chineseErrors,
        App.settings, App.currentMode,
        App.englishCustomBooks, App.chineseCustomBooks,
        {
            englishDeletedWords: App.englishDeletedWords,
            chineseDeletedWords: App.chineseDeletedWords,
            englishDeletedErrors: App.englishDeletedErrors,
            chineseDeletedErrors: App.chineseDeletedErrors,
            englishDeletedBooks: App.englishDeletedBooks,
            chineseDeletedBooks: App.chineseDeletedBooks
        }
    );
}

function loadData() {
    const data = DataManager.load();

    App.englishWords = data.englishWords;
    App.englishErrors = data.englishErrors;
    App.chineseWords = data.chineseWords;
    App.chineseErrors = data.chineseErrors;
    App.settings = { ...App.settings, ...data.settings };

    // 删除记录（墓碑）
    App.englishDeletedWords = data.englishDeletedWords || {};
    App.chineseDeletedWords = data.chineseDeletedWords || {};
    App.englishDeletedErrors = data.englishDeletedErrors || {};
    App.chineseDeletedErrors = data.chineseDeletedErrors || {};
    App.englishDeletedBooks = data.englishDeletedBooks || {};
    App.chineseDeletedBooks = data.chineseDeletedBooks || {};

    // 修正 id 计数器：否则刷新页面后 nextId 归 1，新导入的词会与已有词撞 id
    App.nextId = DataManager.maxWordId(App.englishWords, App.chineseWords) + 1;

    if (data.mode === 'english' || data.mode === 'chinese') {
        App.currentMode = data.mode;
    }
    
    // 加载自定义词库（自动迁移旧数据到树形结构）
    App.englishCustomBooks = migrateToTreeStructure(data.englishCustomBooks || {});
    App.chineseCustomBooks = migrateToTreeStructure(data.chineseCustomBooks || {});
    
    // 初始化展开状态（根目录默认展开）
    if (!App.expandedFolders) {
        App.expandedFolders = { english: new Set(), chinese: new Set() };
    }
    App.expandedFolders[App.currentMode].add('root');
}

// ==================== 云同步（GitHub 仓库作为云端存储） ====================

/** 收集本地全部数据（含墓碑），供上传 / 备份使用 */
function collectLocalData() {
    return {
        englishWords: App.englishWords,
        englishErrors: App.englishErrors,
        englishCustomBooks: App.englishCustomBooks,
        englishDeletedWords: App.englishDeletedWords,
        englishDeletedErrors: App.englishDeletedErrors,
        englishDeletedBooks: App.englishDeletedBooks,
        chineseWords: App.chineseWords,
        chineseErrors: App.chineseErrors,
        chineseCustomBooks: App.chineseCustomBooks,
        chineseDeletedWords: App.chineseDeletedWords,
        chineseDeletedErrors: App.chineseDeletedErrors,
        chineseDeletedBooks: App.chineseDeletedBooks
    };
}

/** 数据整体变化后刷新界面 */
function refreshAfterDataChange() {
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    renderCustomWordBooks();
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateCounts(App.words, App.selectedWords);
    updateErrorCounts();
}

/** 把主词库最新内容回填到两种模式的小词库副本 */
function backfillAllCustomBookCopies() {
    backfillCustomBookCopies(null, 'english');
    backfillCustomBookCopies(null, 'chinese');
}

/** 同步前留一份快照，供「撤销上次同步」使用 */
function takeSyncSnapshot() {
    try {
        SyncManager.takeSnapshot(DataManager.backupExport(collectLocalData()));
    } catch (e) {}
}

/** 判断合并结果是否真的有变化 */
function syncStatsChanged(stats) {
    if (!stats) return false;
    const en = stats.english || {};
    const ch = stats.chinese || {};
    return ((en.added || 0) + (en.updated || 0) + (en.deleted || 0) +
            (ch.added || 0) + (ch.updated || 0) + (ch.deleted || 0) +
            (stats.nodes || 0)) > 0;
}

/** 把统计翻译成人话 */
function describeSyncStats(stats) {
    if (!stats) return '无变化';
    const en = stats.english || {};
    const ch = stats.chinese || {};
    const added = (en.added || 0) + (ch.added || 0);
    const updated = (en.updated || 0) + (ch.updated || 0);
    const deleted = (en.deleted || 0) + (ch.deleted || 0);
    const parts = [];
    if (added) parts.push('新增 ' + added + ' 个词');
    if (updated) parts.push('更新 ' + updated + ' 个');
    if (deleted) parts.push('删除 ' + deleted + ' 个');
    if (stats.nodes) parts.push('新增 ' + stats.nodes + ' 个小词库');
    return parts.length ? parts.join('，') : '无变化';
}

/** 把合并/导入结果写回 App 并刷新界面 */
function applySyncResult(result) {
    App.englishWords = result.englishWords || [];
    App.englishErrors = result.englishErrors || {};
    App.englishCustomBooks = result.englishCustomBooks || {};
    App.englishDeletedWords = result.englishDeletedWords || {};
    App.englishDeletedErrors = result.englishDeletedErrors || {};
    App.englishDeletedBooks = result.englishDeletedBooks || {};

    App.chineseWords = result.chineseWords || [];
    App.chineseErrors = result.chineseErrors || {};
    App.chineseCustomBooks = result.chineseCustomBooks || {};
    App.chineseDeletedWords = result.chineseDeletedWords || {};
    App.chineseDeletedErrors = result.chineseDeletedErrors || {};
    App.chineseDeletedBooks = result.chineseDeletedBooks || {};

    App.nextId = DataManager.maxWordId(App.englishWords, App.chineseWords) + 1;

    // 合并后词条 id 可能变化，清掉选中状态避免错位
    App.selectedWords.clear();
    App.selectedErrorWords.clear();

    saveData();
    refreshAfterDataChange();
}

/** 上传本机数据到云端 */
async function doCloudUpload(silent) {
    if (!SyncManager.isConfigured()) {
        if (!silent) showSyncConfigModal();
        return { ok: false, code: 'noconfig' };
    }
    if (!silent) showNotification('正在上传到云端…', 'info', 2000);

    const payload = JSON.parse(DataManager.backupExport(collectLocalData()));
    const remote = await SyncManager.pull();
    const sha = (remote.ok && remote.sha) ? remote.sha : null;

    // 云端已有数据时提醒：上传是「用本机覆盖云端」，别用旧数据盖掉新数据
    if (!silent && remote.ok && remote.data) {
        const rd = remote.data.backupDate;
        const when = rd ? new Date(rd).toLocaleString('zh-CN') : '时间未知';
        if (!confirm('云端已有数据（' + when + '）。\n\n上传会用【本机数据】覆盖云端，请确认本机确实是最新的。\n若不确定，建议先点「从云端同步」做合并。\n\n确定上传吗？')) {
            return { ok: false, code: 'cancel' };
        }
    }

    const res = await SyncManager.push(payload, sha, '同步词库 ' + new Date().toLocaleString());
    if (!res.ok) {
        showNotification('上传失败：' + res.message, 'error', 6000);
        return res;
    }
    SyncManager.setLastSync(new Date().toISOString());
    SyncManager.saveConfig({ sha: res.sha || sha || '' });
    renderSyncStatus();
    showNotification('已上传到云端（' + res.sizeKB + ' KB）', 'success');
    return res;
}

/**
 * 从云端同步。
 * @param {boolean} force true = 强制对齐云端（用云端数据整体覆盖本机）
 */
async function doCloudSync(force) {
    if (!SyncManager.isConfigured()) {
        showSyncConfigModal();
        return { ok: false, code: 'noconfig' };
    }

    const remote = await SyncManager.pull();
    if (!remote.ok) {
        showNotification('同步失败：' + remote.message, 'error', 6000);
        return remote;
    }
    if (remote.empty || !remote.data) {
        showNotification('云端还没有数据，先点「上传到云端」', 'info', 5000);
        return { ok: false, code: 'empty' };
    }

    if (force && !confirm('强制对齐会用云端数据覆盖本机词库，本机独有的词会丢失。\n建议先点「上传到云端」保留本机版本。\n\n确定继续吗？')) {
        return { ok: false, code: 'cancel' };
    }

    takeSyncSnapshot();

    const result = DataManager.backupImport(remote.data, collectLocalData(), {
        englishWords: true, englishErrors: true, englishCustomBooks: true,
        chineseWords: true, chineseErrors: true, chineseCustomBooks: true,
        merge: !force
    });

    applySyncResult(result);
    backfillAllCustomBookCopies();

    SyncManager.setLastSync(new Date().toISOString());
    SyncManager.saveConfig({ sha: remote.sha || '' });
    renderSyncStatus();

    showNotification(force ? '已强制对齐云端' : '同步完成：' + describeSyncStats(result.stats), 'success', 6000);
    return { ok: true, stats: result.stats };
}

/** 打开 App 时的静默自动同步（失败不打扰） */
async function autoSyncOnStart() {
    if (!SyncManager.isConfigured()) return;
    if (App.isDictating) return;

    const remote = await SyncManager.pull();
    if (!remote.ok || remote.empty || !remote.data) return;

    const result = DataManager.backupImport(remote.data, collectLocalData(), { merge: true });
    if (!syncStatsChanged(result.stats)) return;   // 没变化就什么都不做

    takeSyncSnapshot();                            // 有变化才留快照
    applySyncResult(result);
    backfillAllCustomBookCopies();

    SyncManager.setLastSync(new Date().toISOString());
    SyncManager.saveConfig({ sha: remote.sha || '' });
    renderSyncStatus();
    showNotification('☁️ 已从云端同步：' + describeSyncStats(result.stats), 'success', 6000);
}

/** 撤销上次同步（恢复到同步前） */
function undoLastSync() {
    const snap = SyncManager.getSnapshot();
    if (!snap) {
        showNotification('没有可撤销的同步记录', 'info');
        return;
    }
    if (!confirm('恢复到上次同步之前的状态？')) return;

    let data;
    try {
        data = JSON.parse(snap);
    } catch (e) {
        showNotification('快照已损坏，无法恢复', 'error');
        return;
    }

    const empty = {
        englishWords: [], englishErrors: {}, englishCustomBooks: {},
        chineseWords: [], chineseErrors: {}, chineseCustomBooks: {},
        englishDeletedWords: {}, chineseDeletedWords: {},
        englishDeletedErrors: {}, chineseDeletedErrors: {},
        englishDeletedBooks: {}, chineseDeletedBooks: {}
    };
    const result = DataManager.backupImport(data, empty, { merge: false });

    applySyncResult(result);
    SyncManager.clearSnapshot();
    showNotification('已恢复到同步前的状态', 'success');
}

// ==================== 初始化 ====================

function initApp() {
    loadData();
    
    // 初始化音频
    AudioManager.init();
    
    // 更新UI
    updateModeUI(App.currentMode, App.settings);
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    renderCustomWordBooks();

    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateCounts(App.words, App.selectedWords);
    updateErrorCounts();
    
    // 设置事件监听
    setupEventListeners(App.settings);
    
    // 注册PWA
    registerPWA();
    
    // 键盘快捷键
    setupKeyboardShortcuts();

    // 同步状态文字
    renderSyncStatus();

    // 云端自动同步：静默执行，失败不打扰用户
    setTimeout(() => { autoSyncOnStart(); }, 1200);

    console.log('✅ 英语听写工具已就绪');
}

// PWA注册
function registerPWA() {
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/service-worker.js')
                .then((registration) => {
                    console.log('SW registered:', registration.scope);
                })
                .catch((error) => {
                    console.log('SW registration failed:', error);
                });
        });
    }
}

// 键盘快捷键
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Ctrl+Enter 开始听写
        if (e.ctrlKey && e.key === 'Enter' && !App.isDictating) {
            startDictation();
        }
        // Escape 停止听写
        else if (e.key === 'Escape' && App.isDictating) {
            stopDictation();
        }
        // Escape 清空搜索（不在输入框中时）
        else if (e.key === 'Escape' && !App.isDictating && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
            const searchInput = document.getElementById('wordSearchInput');
            if (searchInput && searchInput.value) {
                searchInput.value = '';
                currentWordSearch = '';
                renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
            }
        }
        // Space 播放当前单词（仅在听写时，且不在输入框/文本框中）
        else if (e.key === ' ' && App.isDictating && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
            e.preventDefault();
            playWord(App.currentSession[App.currentIndex]?.word, App.currentMode, App.settings.speechRate);
        }
        // PageUp / PageDown 上一题 / 下一题（仅在听写时；先拦滚动，再忽略长按连发）
        else if ((e.key === 'PageUp' || e.key === 'PageDown') && App.isDictating) {
            e.preventDefault();
            if (e.repeat) return;
            if (e.key === 'PageUp') {
                previousWord();
            } else {
                nextWord();
            }
        }
    });
}

// ==================== 模式切换 ====================

function switchMode(mode) {
    if (App.currentMode === mode) return;

    App.currentMode = mode;
    App.selectedWords.clear();
    App.selectedErrorWords.clear();
    App.currentSession = [];
    App.currentIndex = 0;
    App.correctCount = 0;
    App.isDictating = false;
    App.isSortedByAlpha = false;
    App.isWordAllSelected = false;
    App.isErrorSortedByAlpha = false;

    if (App.autoPlayTimer) {
        clearTimeout(App.autoPlayTimer);
        App.autoPlayTimer = null;
    }

    saveData();
    updateModeUI(App.currentMode, App.settings);
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    renderCustomWordBooks();
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateCounts(App.words, App.selectedWords);
    updateErrorCounts();

    // 重置排序按钮状态
    const sortWordsBtn = document.getElementById('sortWordsBtn');
    if (sortWordsBtn) {
        sortWordsBtn.classList.remove('active');
    }
    const sortErrorsBtn = document.getElementById('sortErrorsBtn');
    if (sortErrorsBtn) {
        sortErrorsBtn.classList.remove('active');
    }
    const selectAllBtn = document.getElementById('selectAllBtn');
    if (selectAllBtn) {
        selectAllBtn.classList.remove('active');
    }
    
    // 清空搜索框
    const searchInput = document.getElementById('wordSearchInput');
    if (searchInput) {
        searchInput.value = '';
        currentWordSearch = '';
    }
}

// ==================== 词库排序 ====================

function toggleWordSort() {
    App.isSortedByAlpha = !App.isSortedByAlpha;

    if (App.isSortedByAlpha) {
        // 按首字母A-Z排序（不区分大小写）
        App.words.sort((a, b) => a.word.toLowerCase().localeCompare(b.word.toLowerCase()));
        showNotification('已按字母顺序排列', 'info');
    } else {
        // 恢复添加顺序（按id升序）
        App.words.sort((a, b) => a.id - b.id);
        showNotification('已恢复默认排序', 'info');
    }

    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);

    // 更新按钮状态
    const sortBtn = document.getElementById('sortWordsBtn');
    if (sortBtn) {
        sortBtn.classList.toggle('active', App.isSortedByAlpha);
    }
}

// ==================== 词库全选切换 ====================

function toggleWordSelectAll() {
    App.isWordAllSelected = !App.isWordAllSelected;

    if (App.isWordAllSelected) {
        // 全选：选中所有单词
        App.words.forEach(w => App.selectedWords.add(w.id));
        showNotification('已全选', 'info');
    } else {
        // 清空：取消所有选中
        App.selectedWords.clear();
        showNotification('已取消全选', 'info');
    }

    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    updateCounts(App.words, App.selectedWords);

    // 更新按钮状态
    const selectAllBtn = document.getElementById('selectAllBtn');
    if (selectAllBtn) {
        selectAllBtn.classList.toggle('active', App.isWordAllSelected);
    }
}

// ==================== 单词管理 ====================

/**
 * 解析单词输入行
 * 支持格式：
 *   英语模式：
 *   - apple 苹果           （空格分隔）
 *   - banana,香蕉         （逗号分隔）
 *   - apple   苹果         （多个空格/Tab分隔）
 *   - apple苹果            （粘连，自动识别）
 *   - get up 起床         （英文词组）
 *   - hello world.        （英文句子，自动识别）
 *   语文模式：
 *   - 屋檐               （纯中文，直接导入）
 * @param {string} line - 输入行
 * @param {string} mode - 'english' 或 'chinese'
 * @returns {object|null} - { word, meaning } 或 null（无效行）
 */
function parseWordLine(line, mode = 'english') {
    const trimmed = line.trim();
    if (!trimmed) return null;

    // 语文模式：支持三种写法，全部向后兼容
    //   1) 竖线分段（字段明确）：词语|释义|例句1；例句2
    //   2) 空格分段：词语 释义
    //   3) 纯词语（旧写法）：整行作为词语
    if (mode === 'chinese') {
        if (/[|｜]/.test(trimmed)) {
            const segments = trimmed.split(/[|｜]/);
            const word = (segments[0] || '').trim();
            if (word) {
                const meaning = (segments[1] || '').trim();
                const examplesRaw = (segments[2] || '').trim();
                return {
                    word: word,
                    meaning: meaning || null,
                    examples: examplesRaw
                        ? examplesRaw.split(/[;；]/).map(s => s.trim()).filter(Boolean)
                        : []
                };
            }
        }

        // 空格分段：仅当"词头"较短且含中文、"词头之后"也含中文时才拆
        // 例如 "郁郁葱葱 形容草木苍翠茂盛。"
        const spaceMatch = trimmed.match(/^(\S{1,10})[\s\u3000]+(.+)$/);
        if (spaceMatch) {
            const head = spaceMatch[1].trim();
            const rest = spaceMatch[2].trim();
            if (head && rest && /[\u4e00-\u9fff]/.test(head) && /[\u4e00-\u9fff]/.test(rest)) {
                return { word: head, meaning: rest, examples: [] };
            }
        }

        // 纯词语：整行作为词语（旧行为，不含释义的行照旧处理）
        return { word: trimmed, meaning: null, examples: [] };
    }

    // 英语模式：竖线分段（字段明确，可带例句；半角 | 与全角 ｜ 都认）
    //   apple|苹果|I like apples.；An apple a day.  → 词 / 释义 / 例句
    //   apple|苹果                                  → 词 / 释义（无例句）
    //   apple||I like apples.                       → 词 / 例句（释义留空）
    //   apple 苹果|I like apples.                    → 首段已含中文时，先按空格规则拆词头/释义，其余段作例句
    if (/[|｜]/.test(trimmed)) {
        const segments = trimmed.split(/[|｜]/);
        const head = (segments[0] || '').trim();

        if (head) {
            let word = head;
            let meaning = null;
            let exampleSegments;

            if (/[\u4e00-\u9fff]/.test(head)) {
                // 首段含中文 → 复用同一套空格规则拆开（首段已无竖线，不会无限递归）
                const inner = parseWordLine(head, 'english');
                if (inner) {
                    word = inner.word;
                    meaning = inner.meaning || null;
                }
                exampleSegments = segments.slice(1);
            } else {
                // 首段是纯英文 → 第 2 段作释义，第 3 段起作例句
                meaning = (segments[1] || '').trim() || null;
                exampleSegments = segments.slice(2);
            }

            // 词头必须含字母，否则视为无效行，回落到下面的旧逻辑
            if (/[a-zA-Z]/.test(word)) {
                const examples = exampleSegments
                    .map(s => s.trim())
                    .filter(Boolean)
                    .reduce((acc, s) => acc.concat(
                        s.split(/[;；]/).map(x => x.trim()).filter(Boolean)
                    ), []);
                return { word: word, meaning: meaning, examples: examples };
            }
        }
    }

    // 英语模式：检测是否包含中文字符
    const hasChinese = /[\u4e00-\u9fff]/.test(trimmed);

    if (hasChinese) {
        // 解析格式：英文词组 + 空格 + 中文释义
        // 核心逻辑：从后往前找第一个"空格后紧跟中文"的位置
        // 例如：
        //   "is 是" → 最后一个空格(位置2)后是"是"(中文) ✓
        //   "next to 紧挨着" → 最后一个空格(位置8)后是"紧"(中文) ✓
        //   "do kung fu练功夫" → 从后往前找到"fu"后的空格 ✓
        
        // 找出所有空格的位置
        const spaceIndices = [];
        for (let i = 0; i < trimmed.length; i++) {
            if (trimmed[i] === ' ') {
                spaceIndices.push(i);
            }
        }
        
        if (spaceIndices.length > 0) {
            // 从后往前检查每个空格，找到第一个后跟中文的
            for (let i = spaceIndices.length - 1; i >= 0; i--) {
                const spaceIndex = spaceIndices[i];
                const afterSpace = trimmed.substring(spaceIndex + 1).trim();
                
                if (afterSpace && /[\u4e00-\u9fff]/.test(afterSpace[0])) {
                    // 找到分隔点
                    const englishPart = trimmed.substring(0, spaceIndex).trim();
                    const chinesePart = afterSpace;
                    
                    // 确保英文部分包含至少一个字母
                    if (/[a-zA-Z]/.test(englishPart)) {
                        return { word: englishPart, meaning: chinesePart, examples: [] };
                    }
                }
            }
        }
        
        // fallback：找到第一个中文字符，再向左把紧邻中文的
        // 空格 / 中文标点 / 括号等"非英文"字符归入中文一侧
        // 例外：半角句号 "." 属于英文一侧，遇到就停，不再往左收
        // 例如 "healthy （有益）健康的" → 英文 "healthy" / 中文 "（有益）健康的"
        //      "Good morning.早上好"   → 英文 "Good morning." / 中文 "早上好"
        let cjkIndex = -1;
        for (let i = 0; i < trimmed.length; i++) {
            if (/[\u4e00-\u9fff]/.test(trimmed[i])) {
                cjkIndex = i;
                break;
            }
        }

        if (cjkIndex > 0) {
            let boundary = cjkIndex;
            // 把中文左侧紧邻的空格、括号、标点（非英文字母/数字/连字符）归入中文，
            // 但半角句号 "." 例外（它是英文的一部分，不该跑进释义）
            while (boundary > 0 && trimmed[boundary - 1] !== '.' && !/[a-zA-Z0-9\-]/.test(trimmed[boundary - 1])) {
                boundary--;
            }
            const englishPart = trimmed.substring(0, boundary).trim();
            // 分界处残留的句号（中文 。或全角 ．、以及多余的半角 .）两边都不属于 → 丢掉
            const chinesePart = trimmed.substring(boundary).trim().replace(/^[。．.]+/, '').trim();

            // 确保英文部分以字母开头
            if (/^[a-zA-Z]/i.test(englishPart)) {
                return { word: englishPart, meaning: chinesePart, examples: [] };
            }
        }

        // 有中文但无法解析 → 跳过
        return null;
    } else {
        // 情况B: 输入不包含中文（纯英文）
        return { word: trimmed, meaning: null, examples: [] };
    }
}

/**
 * 收集当前模式下"已存在"的词语集合（主词库 + 所有小词库里的副本）
 * 用于判断一行输入是"新增"还是"更新已有词条"
 */
function collectExistingWordKeys() {
    const keys = new Set();
    App.words.forEach(w => { if (w && typeof w.word === 'string') keys.add(w.word.toLowerCase()); });
    Object.values(getCurrentCustomBooks()).forEach(node => {
        if (!Array.isArray(node.words)) return;
        node.words.forEach(w => { if (w && typeof w.word === 'string') keys.add(w.word.toLowerCase()); });
    });
    return keys;
}

/** 这一行是否带有可写入词库的内容（释义或例句） */
function hasUpdatePayload(item) {
    if (!item) return false;
    return !!((item.meaning && item.meaning.trim()) || (item.examples && item.examples.length));
}

/**
 * 把「词语 → 释义/例句」就地写入已有词条。
 * 更新范围：主词库 + 当前模式下的所有小词库（含各单元内的词条副本），
 * 所以同一个词无论被分到哪个小词库，都能一次同步到位，无需逐个查找。
 * 只覆盖本次确实提供的内容：没给释义就不动原释义，没给例句就保留原例句。
 * @param {Array<{word:string, meaning?:string|null, examples?:string[]}>} updates
 * @returns {number} 实际更新的词条数（按词语去重）
 */
function applyWordUpdates(updates) {
    if (!updates || updates.length === 0) return 0;

    // 同一个词在一次输入里出现多行时，后面的内容补齐前面的空字段
    const index = new Map();
    updates.forEach(item => {
        const key = item.word.toLowerCase();
        const meaning = (item.meaning && item.meaning.trim()) ? item.meaning.trim() : null;
        const examples = (item.examples && item.examples.length) ? item.examples : null;
        const prev = index.get(key);
        if (!prev) {
            index.set(key, { meaning: meaning, examples: examples });
        } else {
            if (!prev.meaning && meaning) prev.meaning = meaning;
            if (!prev.examples && examples) prev.examples = examples;
        }
    });

    const matched = new Set();
    const patch = (target) => {
        if (!target || typeof target.word !== 'string') return;
        const p = index.get(target.word.toLowerCase());
        if (!p) return;
        if (p.meaning) target.meaning = p.meaning;
        if (p.examples) target.examples = p.examples.slice();
        target.updatedAt = new Date().toISOString();   // 供跨设备合并时判断谁更新
        matched.add(target.word.toLowerCase());
    };

    App.words.forEach(patch);
    Object.values(getCurrentCustomBooks()).forEach(node => {
        if (!Array.isArray(node.words)) return;
        node.words.forEach(patch);
    });

    return matched.size;
}

/**
 * 收集当前模式下"释义或例句缺失"的词条。
 * 范围：主词库 + 当前模式下所有小词库（含各单元内的词条副本），按词语去重。
 * @returns {Array<object>} 缺内容词条对象列表（保持首次出现顺序）
 */
function collectWordsMissingMeaning() {
    const seen = new Set();
    const list = [];
    const scan = (w) => {
        if (!w || typeof w.word !== 'string') return;
        const word = w.word.trim();
        if (!word) return;
        const key = word.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        const noMeaning = !w.meaning || !String(w.meaning).trim();
        const noExamples = !(w.examples && w.examples.length);
        if (noMeaning || noExamples) list.push(w);
    };
    App.words.forEach(scan);
    Object.values(getCurrentCustomBooks()).forEach(node => {
        if (Array.isArray(node.words)) node.words.forEach(scan);
    });
    return list;
}

async function bulkImportWords() {
    const textarea = document.getElementById('bulkImport');
    const text = textarea.value.trim();

    if (!text) {
        showNotification(App.currentMode === 'english' ? '请输入单词' : '请输入词语', 'error');
        return;
    }

    const parsedLines = [];   // 本次新增的词条
    const updateLines = [];   // 词库中已存在、且本次带了释义/例句 → 就地更新
    let skippedCount = 0;
    const skippedLines = [];

    // 已存在的词：主词库 + 当前模式下的所有小词库（含各单元内的副本）
    const existingWords = collectExistingWordKeys();
    const seenInInput = new Set();

    text.split(/\n/).forEach((line, lineIndex) => {
        const result = parseWordLine(line, App.currentMode);
        
        if (result === null) {
            // 无效行（如纯中文、空行等）
            const trimmed = line.trim();
            if (trimmed && !existingWords.has(trimmed.toLowerCase())) {
                // 记录跳过的行（可能是用户输入错误）
                skippedLines.push(lineIndex + 1);
                skippedCount++;
            }
            return;
        }

        const key = result.word.toLowerCase();

        // 同一批输入里重复出现 → 只保留第一条
        if (seenInInput.has(key)) {
            skippedCount++;
            return;
        }
        seenInInput.add(key);

        // 词已在库中：本次带了释义/例句就就地更新，否则沿用旧的"跳过"行为
        if (existingWords.has(key)) {
            if (hasUpdatePayload(result)) {
                updateLines.push(result);
            } else {
                skippedCount++;
            }
            return;
        }

        parsedLines.push(result);
        existingWords.add(key);
    });

    const wordType = App.currentMode === 'english' ? '单词' : '词语';

    // 先把已有词条的释义/例句就地写入（主词库 + 所有小词库同步）
    let updatedCount = 0;
    if (updateLines.length > 0) {
        updatedCount = applyWordUpdates(updateLines);
    }

    // 只有"更新"、没有"新增"时直接收尾
    if (parsedLines.length === 0 && updatedCount > 0) {
        saveData();
        renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
        updateCounts(App.words, App.selectedWords);
        if (App.currentMode === 'chinese') renderCustomWordBooks();
        textarea.value = '';
        showNotification(`已更新 ${updatedCount} 个${wordType}的释义/例句`, 'success', 6000);
        return;
    }

    if (parsedLines.length === 0) {
        const msg = skippedCount > 0 
            ? `没有新单词可导入（${skippedCount}行格式无效或重复）` 
            : '没有新单词可导入';
        showNotification(App.currentMode === 'english' ? msg : '没有新词语可导入', 'info');
        return;
    }

    const startTime = Date.now();
    showNotification(`正在导入 ${parsedLines.length} 个${wordType}，请稍候...`, 'info');

    // 语文模式：直接批量添加
    if (App.currentMode === 'chinese') {
        const idBase = App.nextId;
        App.nextId += parsedLines.length;
        const results = parsedLines.map((item, index) => ({
            id: idBase + index,
            word: item.word,
            meaning: item.meaning || '',
            pronunciation: '',
            partOfSpeech: '',
            examples: item.examples || [],
            addedAt: new Date().toISOString()
        }));

        App.words.push(...results);
        saveData();
        renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
        updateCounts(App.words, App.selectedWords);
        if (updatedCount > 0) renderCustomWordBooks();
        textarea.value = '';

        const totalTime = Math.round((Date.now() - startTime) / 1000);
        const skipMsg = skippedCount > 0 ? ` | 跳过${skippedCount}行` : '';
        const updateMsg = updatedCount > 0 ? ` | 更新${updatedCount}个已有词条` : '';
        showNotification(`导入完成: 新增${results.length}个${wordType}${updateMsg}${skipMsg} | 用时: ${totalTime}秒`, 'success', 6000);
        return;
    }

    // 英语模式：批量获取单词信息
    const concurrencyLimit = 20;
    const results = [];
    let completed = 0;
    const idBase = App.nextId;
    App.nextId += parsedLines.length;

    // 统计用户自定义释义的数量
    const customMeaningCount = parsedLines.filter(p => p.meaning !== null).length;

    for (let i = 0; i < parsedLines.length; i += concurrencyLimit) {
        const batch = parsedLines.slice(i, i + concurrencyLimit);

        const batchPromises = batch.map(async (item, index) => {
            try {
                let data = { meaning: '', pronunciation: '', partOfSpeech: '' };

                // 如果用户提供了释义，直接使用，不再调用API
                if (item.meaning !== null) {
                    data.meaning = item.meaning;
                } else {
                    // 纯英文单词，调用API获取释义
                    data = await fetchWordData(item.word);
                }

                completed++;

                if (completed % 5 === 0) {
                    const progress = Math.round((completed / parsedLines.length) * 100);
                    const elapsed = Math.round((Date.now() - startTime) / 1000);
                    showNotification(`导入进度: ${progress}% (${completed}/${parsedLines.length}) | 已用时: ${elapsed}秒`, 'info', 2000);
                }

                return {
                    id: idBase + i + index,
                    word: item.word,
                    meaning: data.meaning || '',
                    pronunciation: data.pronunciation || '',
                    partOfSpeech: data.partOfSpeech || '',
                    examples: item.examples || [],
                    addedAt: new Date().toISOString()
                };
            } catch (error) {
                completed++;
                return {
                    id: idBase + i + index,
                    word: item.word,
                    meaning: item.meaning || '',
                    pronunciation: '',
                    partOfSpeech: '',
                    examples: item.examples || [],
                    addedAt: new Date().toISOString()
                };
            }
        });

        const batchResults = await Promise.all(batchPromises);
        results.push(...batchResults);
    }

    const totalTime = Math.round((Date.now() - startTime) / 1000);

    App.words.push(...results);

    saveData();
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    updateCounts(App.words, App.selectedWords);
    textarea.value = '';

    // 统计结果
    const successCount = results.filter(r => r.meaning && r.meaning.length > 0).length;
    const basicCount = results.length - successCount;
    const skipMsg = skippedCount > 0 ? ` | 跳过${skippedCount}行` : '';
    const customMsg = customMeaningCount > 0 ? ` | 自定义释义: ${customMeaningCount}个` : '';
    const updateMsg = updatedCount > 0 ? ` | 更新${updatedCount}个已有词条` : '';

    showNotification(`导入完成: 新增${results.length}个${wordType}${customMsg}${updateMsg}${skipMsg} | 用时: ${totalTime}秒`, 'success', 6000);
}

/**
 * 记录「某个词被删除」，写入墓碑（按当前模式）。
 * 云端同步时据此判断"这个词是主动删掉的"，避免被其它终端的旧数据复活。
 */
function recordWordDeletion(word) {
    if (!word || typeof word !== 'string' || !word.trim()) return;
    App.deletedWords[word.trim().toLowerCase()] = new Date().toISOString();
}

/**
 * 记录「某条错词被删除」，写入墓碑。
 * 注意：听写时因答对而自动减到 0 不算删除意图，不记墓碑（那是学习记录）；
 * 只有用户主动删除 / 手工把次数改为 0 才记录。
 */
function recordErrorDeletion(word) {
    if (!word || typeof word !== 'string' || !word.trim()) return;
    App.deletedErrors[word.trim().toLowerCase()] = new Date().toISOString();
}

/** 取消「某条错词」的墓碑（该词又被拼错 / 重新加入错题本时调用） */
function clearErrorTombstone(word) {
    if (!word || typeof word !== 'string') return;
    delete App.deletedErrors[word.trim().toLowerCase()];
}

/** 从错词本删除单条（记墓碑，供跨设备同步） */
function deleteErrorWord(word) {
    recordErrorDeletion(word);
    delete App.errors[word];
    App.selectedErrorWords.delete(word);
    saveData();
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateErrorCounts();
}

function deleteWord(id) {
    if (!confirm('确定删除这个单词吗？')) return;

    const target = App.words.find(w => w.id === id);
    if (target) recordWordDeletion(target.word);

    App.words = App.words.filter(w => w.id !== id);
    App.selectedWords.delete(id);
    saveData();
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    updateCounts(App.words, App.selectedWords);
    showNotification('单词已删除', 'info');
}

/**
 * 把小词库里的词条副本刷新为主词库的最新内容。
 * 小词库存的是副本，编辑主词库后副本不会自动跟着变 → 用这个函数回填。
 * @param {Array} sourceWords 主词库中的词条（省略则用整个主词库）
 * @returns {number} 被刷新的副本数量
 */
function backfillCustomBookCopies(sourceWords, mode) {
    const m = mode || App.currentMode;
    const books = m === 'english' ? App.englishCustomBooks : App.chineseCustomBooks;
    if (!books) return 0;

    const srcWords = sourceWords || (m === 'english' ? App.englishWords : App.chineseWords);
    const index = new Map();
    srcWords.forEach(w => {
        if (w && typeof w.word === 'string' && w.word.trim()) {
            index.set(w.word.trim().toLowerCase(), w);
        }
    });
    if (index.size === 0) return 0;

    let count = 0;
    Object.values(books).forEach(node => {
        if (!node || !Array.isArray(node.words)) return;   // 文件夹节点没有 words
        node.words.forEach(copy => {
            if (!copy || typeof copy.word !== 'string') return;
            const src = index.get(copy.word.trim().toLowerCase());
            if (!src) return;
            let changed = false;
            if (copy.meaning !== src.meaning) { copy.meaning = src.meaning; changed = true; }
            if (JSON.stringify(copy.examples || []) !== JSON.stringify(src.examples || [])) {
                copy.examples = (src.examples || []).slice();
                changed = true;
            }
            if (copy.pronunciation !== src.pronunciation) { copy.pronunciation = src.pronunciation; changed = true; }
            if (copy.partOfSpeech !== src.partOfSpeech) { copy.partOfSpeech = src.partOfSpeech; changed = true; }
            if (changed) count++;
        });
    });
    return count;
}

// 编辑单词释义
function editWordMeaning(wordId, newMeaning) {
    const word = App.words.find(w => w.id === wordId);
    if (!word) return;

    word.meaning = newMeaning.trim();
    word.updatedAt = new Date().toISOString();
    // 同步刷新小词库里的同名词条副本，避免"主词库改了、小词库还是旧的"
    backfillCustomBookCopies([word]);
    saveData();
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    renderCustomWordBooks();
}

function toggleWordSelection(id) {
    if (App.selectedWords.has(id)) {
        App.selectedWords.delete(id);
    } else {
        App.selectedWords.add(id);
    }
    updateCounts(App.words, App.selectedWords);
}

function clearSelectedWords() {
    const selectedCount = App.selectedWords.size;
    if (selectedCount === 0) {
        showNotification('请先选择要清理的单词', 'warning');
        return;
    }

    if (!confirm(`确定要清理选中的 ${selectedCount} 个单词吗？`)) return;

    // 逐个写墓碑，供跨设备同步识别删除
    App.words.forEach(w => {
        if (App.selectedWords.has(w.id)) recordWordDeletion(w.word);
    });

    App.words = App.words.filter(w => !App.selectedWords.has(w.id));
    App.selectedWords.clear();
    saveData();
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    updateCounts(App.words, App.selectedWords);
    showNotification(`已清理 ${selectedCount} 个单词`, 'info');
}

// ==================== 听写功能 ====================

function startDictation() {
    // 直接从DOM读取radio button的选中值
    const rangeRadio = document.querySelector('input[name="range"]:checked');
    const range = rangeRadio ? rangeRadio.value : 'all';

    // 直接从DOM读取播放顺序
    const orderRadio = document.querySelector('input[name="order"]:checked');
    const order = orderRadio ? orderRadio.value : 'sequential';

    // 直接从DOM读取播放次数
    const playCountSelect = document.getElementById('playCount');
    const playCount = parseInt(playCountSelect ? playCountSelect.value : '2');

    // 直接从DOM读取播放间隔
    const intervalTimeSelect = document.getElementById('intervalTime');
    const intervalTime = parseInt(intervalTimeSelect ? intervalTimeSelect.value : '5');

    // 直接从DOM读取朗读速度
    const speechRateSelect = document.getElementById('speechRate');
    const speechRate = parseFloat(speechRateSelect ? speechRateSelect.value : '1');

    // 直接从DOM读取抽词数量
    const wordPickCountInput = document.getElementById('wordPickCount');
    const wordPickCount = parseInt(wordPickCountInput ? wordPickCountInput.value : '0');

    // 直接从DOM读取显示选项
    const showMeaning = document.getElementById('showMeaning').checked;
    const showWord = document.getElementById('showWord').checked;
    const showPinyinEl = document.getElementById('showPinyin');
    const showPinyin = showPinyinEl ? showPinyinEl.checked : false;

    // 直接从DOM读取输入模式
    const inputModeRadio = document.querySelector('input[name="inputMode"]:checked');
    const inputMode = inputModeRadio ? inputModeRadio.value : 'offline';

    let wordsToDictate = [];

    if (range === 'all') {
        wordsToDictate = [...App.words];
    } else if (range === 'selected') {
        if (App.selectedWords.size === 0) {
            showNotification('请先选择要听写的单词', 'error');
            return;
        }
        wordsToDictate = App.words.filter(w => App.selectedWords.has(w.id));
    } else if (range === 'errors') {
        const selectedErrors = App.selectedErrorWords.size > 0 ?
            Array.from(App.selectedErrorWords) :
            Object.keys(App.errors).filter(word => App.errors[word] > 0);

        if (selectedErrors.length === 0) {
            showNotification('错词本为空', 'error');
            return;
        }
        // 使用不区分大小写的比较
        const selectedErrorsLower = selectedErrors.map(w => w.toLowerCase());
        wordsToDictate = App.words.filter(w => selectedErrorsLower.includes(w.word.toLowerCase()));
        
        // 处理错词本中但不在词库中的单词 - 自动生成临时单词对象
        const foundWordsLower = wordsToDictate.map(w => w.word.toLowerCase());
        const notFoundInWordList = selectedErrors.filter(w => !foundWordsLower.includes(w.toLowerCase()));
        if (notFoundInWordList.length > 0) {
            const tempWords = notFoundInWordList.map(word => {
                // 主词库没有 → 去「我的词库」按同一个词找一条，照抄成临时词条（只读，不写回任何词库）
                const info = findWordInCustomBooks(word);
                return {
                    id: Date.now() + Math.random(),
                    word: word,
                    meaning: info ? info.meaning : '',
                    pronunciation: info ? info.pronunciation : '',
                    partOfSpeech: info ? info.partOfSpeech : '',
                    examples: info ? info.examples : [],
                    addedAt: new Date().toISOString(),
                    isFromErrorBook: true
                };
            });
            wordsToDictate = [...wordsToDictate, ...tempWords];
        }
    }

    if (wordsToDictate.length === 0) {
        showNotification('没有可听写的单词', 'error');
        return;
    }

    // 抽词数量：先从范围内随机抽取指定数量的单词
    // 播放顺序：决定最终听写的排列顺序
    if (wordPickCount > 0 && wordPickCount < wordsToDictate.length) {
        // 无论播放顺序如何，抽词本身都是随机的
        wordsToDictate = shuffleArray(wordsToDictate).slice(0, wordPickCount);
    }

    // 根据播放顺序决定最终排列
    App.currentSession = order === 'random'
        ? shuffleArray(wordsToDictate)
        : wordsToDictate;

    // 保存最近一次听写记录（与实际听写顺序一致）
    App.lastDictationSession = [...App.currentSession];

    App.currentIndex = 0;
    App.correctCount = 0;
    App.isDictating = true;

    // 将设置保存回App.settings（保持一致性）
    App.settings.range = range;
    App.settings.order = order;
    App.settings.playCount = playCount;
    App.settings.intervalTime = intervalTime;
    App.settings.speechRate = speechRate;
    App.settings.inputMode = inputMode;
    App.settings.showMeaning = showMeaning;
    App.settings.showWord = showWord;
    App.settings.showPinyin = showPinyin;

    document.getElementById('startDictationBtn').classList.add('hidden');
    document.getElementById('stopDictationBtn').classList.remove('hidden');
    document.getElementById('answerInput').value = '';
    document.getElementById('answerInput').focus();

    updateStats(App.currentIndex, App.currentSession.length, App.correctCount);
    updateControlButtons(App.isDictating, App.currentIndex, App.currentSession.length, App.autoPlayTimer);
    playCurrentWord();
    
    showNotification('开始听写', 'info');
}

function stopDictation() {
    App.isDictating = false;
    
    // 清空语音播放队列
    AudioManager.cancelAll();
    
    if (App.autoPlayTimer) {
        clearTimeout(App.autoPlayTimer);
        App.autoPlayTimer = null;
    }
    
    document.getElementById('startDictationBtn').classList.remove('hidden');
    document.getElementById('stopDictationBtn').classList.add('hidden');
    document.getElementById('displayWord').textContent = '准备开始';
    const hintResetEl = document.getElementById('displayHint');
    if (hintResetEl) hintResetEl.replaceChildren();
    const pinyinResetEl = document.getElementById('displayPinyin');
    if (pinyinResetEl) {
        pinyinResetEl.textContent = '';
        pinyinResetEl.style.display = 'none';
    }
    
    updateControlButtons(App.isDictating, App.currentIndex, App.currentSession.length, App.autoPlayTimer);
    
    const accuracy = App.currentSession.length > 0 
        ? Math.round((App.correctCount / App.currentSession.length) * 100) 
        : 0;
    
    showNotification(`听写完成！正确率: ${accuracy}%`, 'success');
}

// 生成中文拼音（依赖 pinyin-pro，浏览器中挂载在 window.pinyinPro）
// 仅对包含中文的内容生成，返回带声调的拼音字符串（如 "yǔ wén"）
function getPinyin(text) {
    if (!text) return '';
    if (!/[\u4e00-\u9fff]/.test(text)) return '';
    if (typeof window === 'undefined' || !window.pinyinPro || typeof window.pinyinPro.pinyin !== 'function') {
        return '';
    }
    try {
        return window.pinyinPro.pinyin(text, { toneType: 'symbol', type: 'string' });
    } catch (e) {
        return '';
    }
}

// 更新显示屏中的拼音行
// forceShow: 临时"显示"模式下一并显示拼音
function updatePinyinDisplay(word, forceShow) {
    const pinyinEl = document.getElementById('displayPinyin');
    if (!pinyinEl) return;
    const shouldShow = App.currentMode === 'chinese' && (App.settings.showPinyin || forceShow);
    const pinyinText = shouldShow ? getPinyin(word) : '';
    pinyinEl.textContent = pinyinText;
    pinyinEl.style.display = pinyinText ? '' : 'none';
}

/**
 * 组装听写显示屏的提示区：释义、例句各占一行，分别以「释义：」「例句：」开头。
 * 例句中出现的词语会用 <span class="hint-word"> 高亮（与显示屏大字同色），一眼看出生词。
 * 全程 DOM 节点拼接 + textContent，不拼 HTML 字符串 → 无 XSS 风险。
 * @param {object} word 词条对象
 * @param {boolean} forceShow 临时"显示"模式：忽略勾选，强制显示全部信息
 * @returns {DocumentFragment|null} 无内容时返回 null
 */
function renderHintText(word, forceShow) {
    if (!word) return null;

    const lines = [];
    if (word.meaning && (forceShow || App.settings.showMeaning)) {
        lines.push({ label: '释义：', text: String(word.meaning), highlight: false });
    }
    if (Array.isArray(word.examples) && word.examples.length > 0 && (forceShow || App.settings.showExamples)) {
        let examplesText = word.examples.join(' / ');
        // 保持原有行为：超长例句先截断（先截断再高亮，避免把高亮标签切断）
        if (examplesText.length > 50) examplesText = examplesText.slice(0, 50) + '…';
        lines.push({ label: '例句：', text: examplesText, highlight: true });
    }

    if (lines.length === 0) return null;

    const fragment = document.createDocumentFragment();
    lines.forEach((line, lineIndex) => {
        if (lineIndex > 0) fragment.appendChild(document.createTextNode('\n'));
        fragment.appendChild(document.createTextNode(line.label));
        if (line.highlight) {
            appendHighlightedText(fragment, line.text, word.word);
        } else {
            fragment.appendChild(document.createTextNode(line.text));
        }
    });
    return fragment;
}

/**
 * 把 text 追加到 parent；命中 target 的片段包进 <span class="hint-word">。
 * 大小写不敏感，所有出现处都高亮；用 indexOf 循环切分（不构造正则），
 * 因此词语里含 . ( ) 等正则特殊字符也不会出错。
 */
function appendHighlightedText(parent, text, target) {
    const haystack = String(text || '');
    const needle = String(target || '');
    if (!needle) {
        parent.appendChild(document.createTextNode(haystack));
        return;
    }

    const lowerHay = haystack.toLowerCase();
    const lowerNeedle = needle.toLowerCase();
    let cursor = 0;
    let found = lowerHay.indexOf(lowerNeedle, cursor);

    while (found !== -1) {
        if (found > cursor) {
            parent.appendChild(document.createTextNode(haystack.slice(cursor, found)));
        }
        const span = document.createElement('span');
        span.className = 'hint-word';
        span.textContent = haystack.slice(found, found + needle.length);
        parent.appendChild(span);

        cursor = found + needle.length;
        found = lowerHay.indexOf(lowerNeedle, cursor);
    }

    if (cursor < haystack.length) {
        parent.appendChild(document.createTextNode(haystack.slice(cursor)));
    }
}

/**
 * 把提示内容写进 #displayHint（先清空再挂载）
 */
function setHintDisplay(word, forceShow) {
    const hintEl = document.getElementById('displayHint');
    if (!hintEl) return;
    hintEl.replaceChildren();
    const fragment = renderHintText(word, forceShow);
    if (fragment) hintEl.appendChild(fragment);
}

function playCurrentWord() {
    if (!App.isDictating || App.currentIndex >= App.currentSession.length) {
        stopDictation();
        return;
    }

    const currentWord = App.currentSession[App.currentIndex];

    document.getElementById('displayWord').textContent =
        (App.settings.showWord || App.isTempShowingWord) ? currentWord.word : '♪';

    setHintDisplay(currentWord, false);

    // 显示拼音（语文模块 + 勾选拼音 或 临时显示）
    updatePinyinDisplay(currentWord.word, App.isTempShowingWord);

    // 直接从DOM读取播放设置
    const playCountEl = document.getElementById('playCount');
    const actualPlayCount = parseInt(playCountEl ? playCountEl.value : '2');

    const speechRateEl = document.getElementById('speechRate');
    const actualSpeechRate = parseFloat(speechRateEl ? speechRateEl.value : '1');

    document.getElementById('answerInput').value = '';

    // 自动播放下一个：使用轮询检测语音完成 + 兜底定时器
    if (App.settings.intervalTime > 0 && App.settings.inputMode === 'offline') {
        if (App.autoPlayTimer) clearTimeout(App.autoPlayTimer);

        // 计算预估播放时长（保守估计：每个单词约2秒 + 间隔）
        const estimatedPlayTime = actualPlayCount * 2000; // 2秒/次，比实际稍长
        const totalWaitTime = estimatedPlayTime + App.settings.intervalTime * 1000;

        // 兜底定时器：保守估计播放时长
        App.autoPlayTimer = setTimeout(() => {
            nextWord();
        }, totalWaitTime);

        // 播放单词 (playCount=0时不朗读，用于线下自测模式)
        if (actualPlayCount > 0) {
            for (let i = 0; i < actualPlayCount; i++) {
                setTimeout(() => {
                    playWord(currentWord.word, App.currentMode, actualSpeechRate);
                }, i * 1500);
            }
        }
    } else if (actualPlayCount > 0) {
        // intervalTime=0 时，只播放不自动切换
        for (let i = 0; i < actualPlayCount; i++) {
            setTimeout(() => playWord(currentWord.word, App.currentMode, actualSpeechRate), i * 1500);
        }
    }

    updateStats(App.currentIndex, App.currentSession.length, App.correctCount);
    updateControlButtons(App.isDictating, App.currentIndex, App.currentSession.length, App.autoPlayTimer);
}

// 复读功能：固定播放1次，不受播放次数设置影响
function replayWord() {
    if (!App.isDictating || App.currentIndex >= App.currentSession.length) {
        stopDictation();
        return;
    }

    const currentWord = App.currentSession[App.currentIndex];
    const speechRateEl = document.getElementById('speechRate');
    const actualSpeechRate = parseFloat(speechRateEl ? speechRateEl.value : '1');

    playWord(currentWord.word, App.currentMode, actualSpeechRate);
}

// 临时显示单词：按下时强制显示完整单词信息，松开/下一题时恢复按设置显示
function toggleShowWord() {
    if (!App.isDictating) return;

    App.isTempShowingWord = !App.isTempShowingWord;

    // 重新渲染当前单词的显示
    const currentWord = App.currentSession[App.currentIndex];

    document.getElementById('displayWord').textContent =
        (App.settings.showWord || App.isTempShowingWord) ? currentWord.word : '♪';

    // 按下显示按钮时，强制显示释义+例句；平时按设置勾选显示
    setHintDisplay(currentWord, App.isTempShowingWord);

    // 显示拼音（语文模块 + 勾选拼音 或 临时显示）
    updatePinyinDisplay(currentWord.word, App.isTempShowingWord);

    // 更新按钮高亮状态
    const showWordBtn = document.getElementById('showWordBtn');
    if (showWordBtn) {
        showWordBtn.classList.toggle('active', App.isTempShowingWord);
    }
}

function playWord(word, mode, speechRate) {
    AudioManager.playWord(word, mode, speechRate);
}

function submitAnswer() {
    if (!App.isDictating) return;
    
    const currentWord = App.currentSession[App.currentIndex];
    const userAnswer = document.getElementById('answerInput').value.trim().toLowerCase();
    const correctAnswer = currentWord.word.toLowerCase();
    
    if (App.autoPlayTimer) {
        clearTimeout(App.autoPlayTimer);
        App.autoPlayTimer = null;
    }
    
    if (userAnswer === correctAnswer) {
        App.correctCount++;
        showNotification('✅ 正确！', 'success');
        
        if (App.errors[currentWord.word]) {
            App.errors[currentWord.word] = Math.max(0, App.errors[currentWord.word] - 1);
            if (App.errors[currentWord.word] === 0) {
                delete App.errors[currentWord.word];
            }
            saveData();
            renderErrorList(App.errors, App.selectedErrorWords, App.words);
        }
    } else {
        showNotification(`❌ 错误！正确答案是: ${currentWord.word}`, 'error');
        
        // 该词又被拼错 → 撤销它的删除记录（否则同步后会被当成"已删除"抹掉）
        clearErrorTombstone(currentWord.word);
        App.errors[currentWord.word] = (App.errors[currentWord.word] || 0) + 1;
        saveData();
        renderErrorList(App.errors, App.selectedErrorWords, App.words);
    }
    
    nextWord();
}


function previousWord() {
    if (!App.isDictating || App.currentIndex <= 0) return;

    App.currentIndex--;
    // 进入上一题时重置临时显示状态
    App.isTempShowingWord = false;
    const showWordBtn = document.getElementById('showWordBtn');
    if (showWordBtn) showWordBtn.classList.remove('active');
    playCurrentWord();
    updateStats(App.currentIndex, App.currentSession.length, App.correctCount);
    updateControlButtons(App.isDictating, App.currentIndex, App.currentSession.length, App.autoPlayTimer);
}

function togglePlayPause() {
    if (!App.isDictating) return;
    
    const btn = document.getElementById('playPauseBtn');
    
    if (App.autoPlayTimer) {
        clearTimeout(App.autoPlayTimer);
        App.autoPlayTimer = null;
        btn.innerHTML = '▶️ 播放';
    } else {
        btn.innerHTML = '⏸️ 暂停';
        playCurrentWord();
    }
}

function nextWord() {
    App.currentIndex++;

    // 进入下一题时重置临时显示状态
    App.isTempShowingWord = false;
    const showWordBtn = document.getElementById('showWordBtn');
    if (showWordBtn) showWordBtn.classList.remove('active');

    if (App.currentIndex >= App.currentSession.length) {
        stopDictation();
    } else {
        setTimeout(() => playCurrentWord(), 500);
    }

    updateStats(App.currentIndex, App.currentSession.length, App.correctCount);
    updateControlButtons(App.isDictating, App.currentIndex, App.currentSession.length, App.autoPlayTimer);
}

function handleEnter(event) {
    if (event.key === 'Enter' && App.isDictating) {
        submitAnswer();
    }
}

// ==================== 错题本 ====================

function addToErrorBook(word) {
    // 重新加入错题本 → 撤销该词的删除记录
    clearErrorTombstone(word);
    App.errors[word] = (App.errors[word] || 0) + 1;
    saveData();
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    showNotification(`已将"${word}"添加到错词本`, 'info');
}

function toggleErrorSelection(word) {
    if (App.selectedErrorWords.has(word)) {
        App.selectedErrorWords.delete(word);
    } else {
        App.selectedErrorWords.add(word);
    }
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateErrorCounts();
}

// ==================== 错题本全选切换 ====================

function toggleErrorSelectAll() {
    App.isErrorAllSelected = !App.isErrorAllSelected;

    const errorWords = Object.keys(App.errors).filter(word => App.errors[word] > 0);

    if (App.isErrorAllSelected) {
        // 全选：选中所有错词
        errorWords.forEach(word => App.selectedErrorWords.add(word));
        showNotification('已全选', 'info');
    } else {
        // 清空：取消所有选中
        App.selectedErrorWords.clear();
        showNotification('已取消全选', 'info');
    }

    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateErrorCounts();

    // 更新按钮状态
    const selectAllBtn = document.getElementById('selectAllErrorsBtn');
    if (selectAllBtn) {
        selectAllBtn.classList.toggle('active', App.isErrorAllSelected);
    }
}

// ==================== 错题本排序 ====================

function toggleErrorSort() {
    App.isErrorSortedByAlpha = !App.isErrorSortedByAlpha;

    if (App.isErrorSortedByAlpha) {
        // 按首字母A-Z排序（不区分大小写）
        showNotification('已按字母顺序排列', 'info');
    } else {
        // 恢复默认排序：按错误次数降序，次数相同按添加时间升序
        showNotification('已恢复默认排序', 'info');
    }

    renderErrorList(App.errors, App.selectedErrorWords, App.words);

    // 更新按钮状态
    const sortBtn = document.getElementById('sortErrorsBtn');
    if (sortBtn) {
        sortBtn.classList.toggle('active', App.isErrorSortedByAlpha);
    }
}

function editErrorCount(word) {
    const currentCount = App.errors[word] || 0;
    const newCount = prompt(`修改 "${word}" 的错误次数（当前：${currentCount}次）`, currentCount);
    
    if (newCount === null) return;
    
    const count = parseInt(newCount);
    if (isNaN(count) || count < 0) {
        showNotification('请输入有效的数字', 'error');
        return;
    }
    
    if (count === 0) {
        recordErrorDeletion(word);   // 手工改为 0 视为主动删除 → 记墓碑
        delete App.errors[word];
        App.selectedErrorWords.delete(word);
    } else {
        clearErrorTombstone(word);   // 又有了次数 → 撤销删除记录
        App.errors[word] = count;
    }
    
    saveData();
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateErrorCounts();
    showNotification(`已更新 "${word}" 的错误次数`, 'success');
}

function deleteSelectedErrors() {
    if (App.selectedErrorWords.size === 0) {
        showNotification('请先选择要删除的错词', 'info');
        return;
    }
    
    if (!confirm(`确定删除选中的 ${App.selectedErrorWords.size} 个错词吗？`)) return;
    
    const wordsToDelete = Array.from(App.selectedErrorWords);
    
    wordsToDelete.forEach(word => {
        recordErrorDeletion(word);   // 记墓碑，供跨设备同步
        delete App.errors[word];
    });
    App.selectedErrorWords.clear();
    
    saveData();
    renderErrorList(App.errors, App.selectedErrorWords, App.words);
    updateErrorCounts();
    showNotification(`已删除 ${wordsToDelete.length} 个错词`, 'success');
}


function exportErrorBook() {
    if (Object.keys(App.errors).length === 0) {
        showNotification('错词本为空', 'error');
        return;
    }
    
    const format = prompt('选择导出格式 (1: TXT, 2: CSV, 3: JSON)', '1');
    let formatType = 'txt';
    if (format === '2') formatType = 'csv';
    else if (format === '3') formatType = 'json';
    
    // 如果有选中的错词，只导出选中的；否则导出全部
    const selectedWords = App.selectedErrorWords.size > 0
        ? Array.from(App.selectedErrorWords)
        : [];
    
    const result = DataManager.exportErrorBook(App.errors, formatType, selectedWords);
    
    if (result.count === 0) {
        showNotification('没有可导出的错词', 'error');
        return;
    }
    
    // 使用安全的日期格式
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const ext = formatType === 'csv' ? 'csv' : formatType === 'json' ? 'json' : 'txt';
    const selectedLabel = selectedWords.length > 0 ? `_已选${selectedWords.length}个` : `_共${result.count}个`;
    const filename = `错词本_${dateStr}${selectedLabel}.${ext}`;
    
    downloadFile(result.content, filename);
    showNotification(`错词本已导出 (${result.count}个)`, 'success');
}

function exportDictationRecord() {
    if (App.lastDictationSession.length === 0) {
        showNotification('没有可导出的听写记录', 'error');
        return;
    }
    
    const format = prompt('选择导出格式 (1: TXT, 2: CSV, 3: JSON)', '1');
    let formatType = 'txt';
    if (format === '2') formatType = 'csv';
    else if (format === '3') formatType = 'json';
    
    let content;
    const words = App.lastDictationSession;
    const modeLabel = App.currentMode === 'english' ? '英语' : '语文';
    // 使用安全的日期格式，避免文件名中的特殊字符
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
    const fullDateTime = `${dateStr} ${timeStr}`;
    
    // 处理单词对象（可能只是字符串或完整对象）
    const safeWords = words.map(w => typeof w === 'string' ? { word: w, meaning: '', pronunciation: '', partOfSpeech: '' } : w);
    
    if (formatType === 'txt') {
        // TXT格式：序号 单词 释义（每行一个）
        const lines = safeWords.map((w, i) => `${i + 1}. ${w.word}${w.meaning ? '  ' + w.meaning : ''}`);
        content = `听写记录 (${modeLabel}) - ${fullDateTime}\n${'='.repeat(40)}\n\n` + lines.join('\n');
    } else if (formatType === 'csv') {
        // CSV格式：序号,单词,释义,音标,词性
        const rows = [['序号', '单词', '释义', '音标', '词性']];
        safeWords.forEach((w, i) => {
            rows.push([i + 1, w.word, w.meaning || '', w.pronunciation || '', w.partOfSpeech || '']);
        });
        content = rows.map(row => row.map(cell => `"${(cell || '').toString().replace(/"/g, '""')}"`).join(',')).join('\n');
    } else {
        // JSON格式
        content = JSON.stringify({
            type: 'dictation_record',
            mode: App.currentMode,
            exportDate: fullDateTime,
            totalWords: safeWords.length,
            words: safeWords.map((w, i) => ({
                index: i + 1,
                word: w.word,
                meaning: w.meaning || '',
                pronunciation: w.pronunciation || '',
                partOfSpeech: w.partOfSpeech || ''
            }))
        }, null, 2);
    }
    
    const ext = formatType === 'csv' ? 'csv' : formatType === 'json' ? 'json' : 'txt';
    const filename = `听写记录_${modeLabel}_${dateStr}_${timeStr}.${ext}`;
    
    downloadFile(content, filename);
    showNotification(`听写记录已导出 (${safeWords.length}个单词)`, 'success');
}

// ==================== 导入导出 ====================

function exportWordList() {
    if (App.words.length === 0) {
        showNotification('词库为空', 'error');
        return;
    }
    
    const format = prompt('选择导出格式 (1: TXT, 2: CSV, 3: JSON)', '1');
    let formatType = 'txt';
    if (format === '2') formatType = 'csv';
    else if (format === '3') formatType = 'json';
    
    const result = DataManager.exportData(App.words, App.errors, formatType);
    
    // 使用安全的日期格式
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const ext = formatType === 'csv' ? 'csv' : formatType === 'json' ? 'json' : 'txt';
    const filename = `${App.currentMode === 'english' ? '英语' : '语文'}词库_${dateStr}.${ext}`;
    
    downloadFile(result.content, filename);
    showNotification(`词库已导出 (${result.count}个)`, 'success');
}

// 导出「缺释义词」：词库里释义或例句缺失的词语（主词库 + 小词库，去重）
function exportWordsMissingMeaning() {
    const missing = collectWordsMissingMeaning();
    if (missing.length === 0) {
        showNotification('没有缺释义或例句的词语', 'info');
        return;
    }

    const format = prompt('选择导出格式 (1: TXT, 2: CSV, 3: JSON)', '1');
    let formatType = 'txt';
    if (format === '2') formatType = 'csv';
    else if (format === '3') formatType = 'json';

    const result = DataManager.exportData(missing, {}, formatType);

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const ext = formatType === 'csv' ? 'csv' : formatType === 'json' ? 'json' : 'txt';
    const filename = `缺释义词_${dateStr}_共${missing.length}个.${ext}`;

    downloadFile(result.content, filename);
    showNotification(`缺释义词已导出 (${missing.length}个)`, 'success');
}

function downloadFile(content, filename) {
    // 确保内容是字符串类型
    const textContent = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
    // 使用 Blob 创建下载链接，支持所有文件类型
    // 添加 UTF-8 BOM 标记，确保手机浏览器正确识别中文编码
    const blob = new Blob(['\uFEFF' + textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // 释放 Blob URL
    setTimeout(() => URL.revokeObjectURL(url), 100);
}

// ==================== 自定义词库 ====================

// 弹出保存自定义词库对话框
function promptSaveCustomBook() {
    const selectedIds = Array.from(App.selectedWords);

    if (selectedIds.length === 0) {
        showNotification('请先选择要保存的单词', 'error');
        return;
    }

    const customBooks = getCurrentCustomBooks();
    
    // 构建词库选项（按文件夹分组）
    const buildBookOptions = (parentId, depth = 0) => {
        const parent = customBooks[parentId];
        if (!parent || !parent.children) return '';
        
        let options = '';
        parent.children.forEach(childId => {
            const item = customBooks[childId];
            if (!item) return;
            
            if (item.type === 'book') {
                const indent = '　'.repeat(depth);
                options += `<option value="${childId}">${indent}追加到"${item.name}"（${item.words.length}个）</option>`;
            } else if (item.type === 'folder') {
                const indent = '　'.repeat(depth);
                options += `<optgroup label="${indent}📁 ${item.name}">`;
                options += buildBookOptions(childId, depth + 1);
                options += `</optgroup>`;
            }
        });
        return options;
    };
    
    const bookOptions = buildBookOptions('root');
    
    // 构建父文件夹选项
    const buildFolderOptions = (parentId, depth = 0) => {
        const parent = customBooks[parentId];
        if (!parent || !parent.children) return '';
        
        let options = '';
        parent.children.forEach(childId => {
            const item = customBooks[childId];
            if (!item || item.type !== 'folder') return;
            
            const indent = '　'.repeat(depth);
            options += `<option value="${childId}">${indent}${item.name}</option>`;
            options += buildFolderOptions(childId, depth + 1);
        });
        return options;
    };
    
    const folderOptions = buildFolderOptions('root');

    const selectHtml = `
        <p style="margin: 10px 0 5px;">保存位置：</p>
        <select id="customBookTarget" style="width: 100%; padding: 8px; margin-bottom: 10px;">
            <option value="">-- 新建词库 --</option>
            ${bookOptions ? `<optgroup label="追加到已有词库">${bookOptions}</optgroup>` : ''}
        </select>
        <p style="margin: 5px 0 5px;">保存到：</p>
        <select id="customBookParent" style="width: 100%; padding: 8px; margin-bottom: 10px;">
            <option value="root">根目录</option>
            ${folderOptions}
        </select>
        <p style="margin: 5px 0 5px;">词库名称：</p>
    `;
    
    const nameInputId = 'customBookName_' + Date.now();

    showCustomPrompt(
        `已选择 ${selectedIds.length} 个单词`,
        `${selectHtml}
        <input type="text" id="${nameInputId}" placeholder="输入词库名称" style="width: 100%; padding: 8px; margin-top: 5px;">`,
        function() {
            const targetValue = document.getElementById('customBookTarget')?.value || '';
            const parentId = document.getElementById('customBookParent')?.value || 'root';
            const name = document.getElementById(nameInputId)?.value || '';

            if (targetValue) {
                // 追加到已有词库
                appendToCustomWordBook(targetValue, selectedIds);
            } else {
                // 新建词库
                createCustomWordBook(name, selectedIds, parentId);
            }
            
            // 刷新自定义小词库显示
            renderCustomWordBooks();
            return true;
        }
    );
}

// 追加单词到已有词库
function appendToCustomWordBook(bookId, wordIds) {
    const customBooks = getCurrentCustomBooks();
    const book = customBooks[bookId];
    
    if (!book) {
        showNotification('未找到该词库', 'error');
        return false;
    }
    
    // 获取选中单词的完整数据
    const wordsToSave = wordIds.map(id => {
        const word = App.words.find(w => w.id === id);
        if (!word) return null;
        return {
            word: word.word,
            meaning: word.meaning || '',
            pronunciation: word.pronunciation || '',
            partOfSpeech: word.partOfSpeech || '',
            examples: word.examples || []
        };
    }).filter(w => w !== null);
    
    if (wordsToSave.length === 0) {
        showNotification('没有有效的单词可保存', 'error');
        return false;
    }
    
    // 去重追加
    const existingWords = new Set(book.words.map(w => w.word.toLowerCase()));
    const newWords = wordsToSave.filter(w => !existingWords.has(w.word.toLowerCase()));
    
    if (newWords.length === 0) {
        showNotification('选中的单词都已存在于该词库中', 'info');
        return false;
    }
    
    book.words.push(...newWords);
    saveData();
    showNotification(`已追加 ${newWords.length} 个单词到"${book.name}"`, 'success');
    return true;
}

// 显示自定义提示框
function showCustomPrompt(title, content, onConfirm) {
    const existingBackdrop = document.querySelector('.modal-backdrop');
    if (existingBackdrop) existingBackdrop.remove();
    const existingModal = document.querySelector('.custom-prompt-modal');
    if (existingModal) existingModal.remove();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:1000;';

    const modal = document.createElement('div');
    modal.className = 'custom-prompt-modal';
    modal.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:white;padding:20px;border-radius:8px;min-width:350px;max-width:90%;z-index:1001;box-shadow:0 4px 20px rgba(0,0,0,0.2);';

    modal.innerHTML = `
        <h3 style="margin: 0 0 15px;">${title}</h3>
        <div id="customPromptContent">${content}</div>
        <div style="text-align: right; margin-top: 15px;">
            <button class="btn btn-secondary" onclick="closeCustomPrompt()">取消</button>
            <button class="btn btn-primary" id="customPromptConfirm">保存</button>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);

    document.getElementById('customPromptConfirm').onclick = function() {
        if (onConfirm()) {
            closeCustomPrompt();
        }
    };

    backdrop.onclick = closeCustomPrompt;
}

function closeCustomPrompt() {
    const backdrop = document.querySelector('.modal-backdrop');
    const modal = document.querySelector('.custom-prompt-modal');
    if (backdrop) backdrop.remove();
    if (modal) modal.remove();
}

// 创建自定义小词库（从选中的单词创建，或追加到已有小词库）
function createCustomWordBook(name, wordIds, parentId = 'root') {
    if (!name || name.trim() === '') {
        showNotification('请输入小词库名称', 'error');
        return false;
    }

    if (!wordIds || wordIds.length === 0) {
        showNotification('请先选择要保存的单词', 'error');
        return false;
    }

    const customBooks = getCurrentCustomBooks();

    // 获取选中单词的完整数据
    const wordsToSave = wordIds.map(id => {
        const word = App.words.find(w => w.id === id);
        if (!word) return null;
        return {
            word: word.word,
            meaning: word.meaning || '',
            pronunciation: word.pronunciation || '',
            partOfSpeech: word.partOfSpeech || '',
            examples: word.examples || []
        };
    }).filter(w => w !== null);

    if (wordsToSave.length === 0) {
        showNotification('没有有效的单词可保存', 'error');
        return false;
    }

    // 创建新小词库
    const bookId = 'book_' + Date.now();
    customBooks[bookId] = {
        id: bookId,
        type: 'book',
        name: name.trim(),
        parent: parentId,
        children: [],
        words: wordsToSave,
        createdAt: new Date().toISOString()
    };
    
    // 添加到父节点的children
    if (customBooks[parentId]) {
        customBooks[parentId].children.push(bookId);
    }
    
    showNotification(`小词库"${name.trim()}"已创建，包含 ${wordsToSave.length} 个单词`, 'success');

    saveData();
    renderCustomWordBooks();
    return true;
}

// 从自定义小词库导入到主词库
function importCustomWordBook(bookId) {
    const customBooks = getCurrentCustomBooks();
    const book = customBooks[bookId];

    if (!book) {
        showNotification('未找到该小词库', 'error');
        return;
    }

    const existingWords = new Set(App.words.map(w => w.word.toLowerCase()));
    const newWords = book.words.filter(w => !existingWords.has(w.word.toLowerCase()));

    if (newWords.length === 0) {
        showNotification('该小词库的所有单词都已存在于词库中', 'info');
        return;
    }

    const idBase = App.nextId;
    App.nextId += newWords.length;

    const wordsToAdd = newWords.map((wordData, index) => ({
        id: idBase + index,
        word: wordData.word,
        meaning: wordData.meaning || '',
        pronunciation: wordData.pronunciation || '',
        partOfSpeech: wordData.partOfSpeech || '',
        examples: wordData.examples || [],
        addedAt: new Date().toISOString(),
        source: `custom_book:${bookId}`
    }));

    App.words.push(...wordsToAdd);
    saveData();
    renderWordList(App.words, App.selectedWords, App.errors, App.currentMode);
    updateCounts(App.words, App.selectedWords);

    showNotification(`已导入 ${newWords.length} 个单词到词库`, 'success');
}

// ==================== 树形词库管理 ====================

// 迁移旧扁平数据到树形结构
function migrateToTreeStructure(oldBooks) {
    // 如果已经包含 root 节点，说明已是新格式
    if (oldBooks.root && oldBooks.root.type === 'root') {
        // 补全缺失的 type 字段（早期节点没有 type，会被同步逻辑误判成「空书」并把词丢掉）
        // 判定优先保词：有词 → book；无词有子节点 → folder；都空 → book（空书，交给「清理空词库」处理）
        Object.values(oldBooks).forEach(item => {
            if (!item || item.type !== undefined) return;
            if (item.id === 'root') { item.type = 'root'; return; }
            const hasWords = Array.isArray(item.words) && item.words.length > 0;
            const hasChildren = Array.isArray(item.children) && item.children.length > 0;
            if (hasWords) item.type = 'book';
            else if (hasChildren) item.type = 'folder';
            else item.type = 'book';
        });
        // 清理 orphaned children（children 数组中引用了不存在的节点）
        Object.values(oldBooks).forEach(item => {
            if (item.children && Array.isArray(item.children)) {
                item.children = item.children.filter(childId => oldBooks[childId] !== undefined);
            }
        });
        // 清理孤立节点（parent 指向不存在的位置）
        Object.values(oldBooks).forEach(item => {
            if (item.parent && item.parent !== 'root' && oldBooks[item.parent] === undefined) {
                // 将孤立节点移到 root 下
                item.parent = 'root';
                if (!oldBooks.root.children.includes(item.id)) {
                    oldBooks.root.children.push(item.id);
                }
            }
        });
        return oldBooks;
    }
    
    // 构建新的树形结构
    const newBooks = {
        root: {
            id: 'root',
            type: 'root',
            name: '我的词库',
            children: []
        }
    };
    
    // 迁移旧数据
    Object.entries(oldBooks).forEach(([id, book]) => {
        if (book && book.id) {
            book.parent = 'root';
            book.children = book.children || [];
            // 清理无效的 children 引用
            book.children = book.children.filter(childId => oldBooks[childId] !== undefined);
            newBooks[id] = book;
            newBooks.root.children.push(id);
        }
    });
    
    return newBooks;
}

// 获取当前模式的自定义词库树形结构
function getCurrentCustomBooks() {
    return App.currentMode === 'english' ? App.englishCustomBooks : App.chineseCustomBooks;
}

// 在「我的词库」中按词面查词（只读，不改动任何对象）；命中返回一份副本字段，查不到返回 null
// 错词本听写时，主词库里没有的错词用它补全释义/例句/音标/词性
function findWordInCustomBooks(word) {
    try {
        const key = String(word || '').trim().toLowerCase();
        if (!key) return null;
        const books = getCurrentCustomBooks();
        if (!books || typeof books !== 'object') return null;

        let fallback = null;
        for (const node of Object.values(books)) {
            if (!node || !Array.isArray(node.words)) continue;
            for (const w of node.words) {
                if (!w || typeof w.word !== 'string') continue;
                if (w.word.trim().toLowerCase() !== key) continue;

                const info = {
                    meaning: typeof w.meaning === 'string' ? w.meaning.trim() : '',
                    pronunciation: typeof w.pronunciation === 'string' ? w.pronunciation : '',
                    partOfSpeech: typeof w.partOfSpeech === 'string' ? w.partOfSpeech : '',
                    examples: Array.isArray(w.examples)
                        ? w.examples.filter(x => typeof x === 'string' && x.trim()).slice()
                        : []
                };
                // 优先取第一本带释义或例句的；都没有就先记住第一条，继续找
                if (info.meaning || info.examples.length > 0) return info;
                if (!fallback) fallback = info;
            }
        }
        return fallback;
    } catch (e) {
        return null;
    }
}

// 获取当前模式的展开状态
function getCurrentExpanded() {
    return App.expandedFolders[App.currentMode];
}

// 切换文件夹展开/折叠状态
function toggleFolderExpanded(folderId) {
    const expanded = getCurrentExpanded();
    if (expanded.has(folderId)) {
        expanded.delete(folderId);
    } else {
        expanded.add(folderId);
    }
    renderCustomWordBooks();
}

// 创建文件夹
function createFolder(name, parentId = 'root') {
    const customBooks = getCurrentCustomBooks();
    
    if (!name || name.trim() === '') {
        showNotification('请输入文件夹名称', 'error');
        return false;
    }
    
    // 检查是否已存在同名文件夹（在指定父目录下）
    const existingNames = Object.values(customBooks)
        .filter(item => item.parent === parentId && item.type === 'folder')
        .map(item => item.name);
    if (existingNames.includes(name.trim())) {
        showNotification('该位置已存在同名文件夹', 'error');
        return false;
    }
    
    // 安全检查：清理 orphaned children（children 数组中引用了不存在的节点）
    // 这可以修复数据合并时可能产生的不一致问题
    Object.values(customBooks).forEach(item => {
        if (item.type === 'folder' && item.children) {
            item.children = item.children.filter(childId => customBooks[childId] !== undefined);
        }
    });
    
    // 同时检查是否有孤立节点（parent 指向不存在的位置）
    // 这些节点应该被视为不存在，可以重新创建同名文件夹
    const orphanedNodes = Object.values(customBooks).filter(item => {
        if (!item.parent || item.parent === 'root') return false;
        return customBooks[item.parent] === undefined;
    });
    const orphanedNames = orphanedNodes.map(item => item.name);
    if (orphanedNodes.length > 0) {
        // 清理孤立节点
        orphanedNodes.forEach(item => {
            delete customBooks[item.id];
        });
        // 从父节点移除引用
        Object.values(customBooks).forEach(item => {
            if (item.children) {
                item.children = item.children.filter(childId => customBooks[childId] !== undefined);
            }
        });
    }
    
    const folderId = 'folder_' + Date.now();
    customBooks[folderId] = {
        id: folderId,
        type: 'folder',
        name: name.trim(),
        parent: parentId,
        children: []
    };
    
    // 添加到父节点的children
    if (customBooks[parentId]) {
        customBooks[parentId].children.push(folderId);
    }
    
    // 默认展开新创建的文件夹
    getCurrentExpanded().add(folderId);
    
    saveData();
    renderCustomWordBooks();
    showNotification(`文件夹"${name.trim()}"已创建`, 'success');
    return true;
}

// 计算节点在「我的词库」中的名称路径（如 四下资料/四下词组）—— 跨设备用它标识同一本词库
function bookNamePath(books, nodeId) {
    return DataManager.bookPathOf(books, nodeId);
}

// 记录某本小词库被删除（墓碑）：供云同步识别「已删除」，避免下次同步又被云端搬回来
function recordBookDeletion(path, mode) {
    if (!path) return;
    const m = mode || App.currentMode;
    const tomb = (m === 'english') ? App.englishDeletedBooks : App.chineseDeletedBooks;
    tomb[path] = new Date().toISOString();
}

// 删除文件夹（递归删除所有子节点）
function deleteFolder(folderId) {
    const customBooks = getCurrentCustomBooks();
    const folder = customBooks[folderId];
    
    if (!folder || folder.type !== 'folder') {
        return false;
    }
    
    // 递归收集所有要删除的节点
    const toDelete = [];
    function collectIds(nodeId) {
        toDelete.push(nodeId);
        const node = customBooks[nodeId];
        if (node && node.children) {
            node.children.forEach(childId => collectIds(childId));
        }
    }
    collectIds(folderId);
    
    const confirmMsg = toDelete.length === 1 
        ? `确定要删除文件夹"${folder.name}"吗？`
        : `确定要删除文件夹"${folder.name}"及其所有内容（共${toDelete.length}项）吗？`;
    
    if (!confirm(confirmMsg)) {
        return false;
    }
    
    // 写删除记录（墓碑）—— 必须在真正删除之前算路径，否则结构已断
    toDelete.forEach(id => recordBookDeletion(bookNamePath(customBooks, id)));
    
    // 从父节点移除
    if (folder.parent && customBooks[folder.parent]) {
        const parent = customBooks[folder.parent];
        parent.children = parent.children.filter(id => id !== folderId);
    }
    
    // 删除所有节点
    toDelete.forEach(id => {
        delete customBooks[id];
        getCurrentExpanded().delete(id);
    });
    
    saveData();
    renderCustomWordBooks();
    showNotification('文件夹已删除', 'info');
    return true;
}

// 删除词库
function deleteCustomWordBook(bookId) {
    const customBooks = getCurrentCustomBooks();
    const book = customBooks[bookId];

    if (!book || book.type !== 'book') {
        return;
    }

    if (!confirm(`确定要删除词库"${book.name}"吗？\n词库中的单词不会被删除。`)) {
        return;
    }

    // 写删除记录（墓碑）
    recordBookDeletion(bookNamePath(customBooks, bookId));

    // 从父节点移除
    if (book.parent && customBooks[book.parent]) {
        const parent = customBooks[book.parent];
        parent.children = parent.children.filter(id => id !== bookId);
    }

    delete customBooks[bookId];
    saveData();
    renderCustomWordBooks();
    showNotification('词库已删除', 'info');
}

// ==================== 清理空词库 ====================

/** 收集空词库：words 为空的书（含"自己是书、0 词但下面挂着文件夹"的畸形节点） */
function collectEmptyBooks(books) {
    const list = [];
    Object.keys(books || {}).forEach(id => {
        if (id === 'root') return;
        const node = books[id];
        if (!node || node.type !== 'book') return;
        if (Array.isArray(node.words) && node.words.length > 0) return;
        list.push({
            id: id,
            name: String(node.name || ''),
            path: bookNamePath(books, id),
            childCount: Array.isArray(node.children) ? node.children.length : 0
        });
    });
    return list;
}

/** 清理空词库（英语 + 语文一起处理；删除会写墓碑，避免同步时又被云端搬回来） */
function cleanEmptyBooks() {
    const targets = [];
    [['english', App.englishCustomBooks, '英语'], ['chinese', App.chineseCustomBooks, '语文']].forEach(t => {
        const items = collectEmptyBooks(t[1]);
        if (items.length) targets.push({ mode: t[0], label: t[2], books: t[1], items: items });
    });
    if (targets.length === 0) {
        showNotification('没有发现空词库', 'info');
        return;
    }

    let total = 0, lines = '';
    targets.forEach(t => {
        lines += `【${t.label}】\n`;
        t.items.forEach((b, i) => {
            total++;
            const tail = b.childCount > 0 ? `（含 ${b.childCount} 个下级，一并删除）` : '';
            lines += `  ${i + 1}. ${b.name}${tail}\n`;
        });
    });
    if (!confirm(`发现 ${total} 个空词库：\n\n${lines}\n全部删除？（删除记录会同步到其他设备）`)) return;

    let removed = 0;
    targets.forEach(t => {
        t.items.forEach(b => {
            if (!t.books[b.id]) return;                      // 可能已被前面的删除带走
            const n = DataManager.removeNodeCascade(t.books, b.id);
            if (n > 0) { recordBookDeletion(b.path, t.mode); removed++; }
        });
    });

    saveData();
    renderCustomWordBooks();
    showNotification(`已清理 ${removed} 个空词库`, 'success', 4000);
}

// ==================== 清理孤立词库节点 ====================

/** 收集孤立节点：从 root 沿 children 走不到的节点（树里看不到，但搜索能命中） */
function collectOrphanNodes(books) {
    const reachable = new Set();
    const walk = (id) => {
        if (!id || reachable.has(id) || !books[id]) return;
        reachable.add(id);
        (Array.isArray(books[id].children) ? books[id].children : []).forEach(walk);
    };
    walk('root');
    // 树上正常节点的「类型|路径」集合：孤立节点与之同名同路径时，不写墓碑（否则会连带删掉树上那个）
    const reachableKeys = new Set();
    reachable.forEach(id => { if (id !== 'root') reachableKeys.add(DataManager.kindOf(books[id]) + '|' + bookNamePath(books, id)); });
    const list = [];
    Object.keys(books || {}).forEach(id => {
        if (id === 'root' || reachable.has(id)) return;
        const node = books[id];
        if (!node) return;
        const path = bookNamePath(books, id);
        const kind = DataManager.kindOf(node);
        list.push({
            id: id,
            name: String(node.name || ''),
            path: path,
            words: Array.isArray(node.words) ? node.words.length : 0,
            children: Array.isArray(node.children) ? node.children.length : 0,
            shadowed: reachableKeys.has(kind + '|' + path)
        });
    });
    return list;
}

/** 清理孤立词库节点（英语 + 语文一起处理；写墓碑防同步回来） */
function cleanOrphanNodes() {
    const targets = [];
    [['english', App.englishCustomBooks, '英语'], ['chinese', App.chineseCustomBooks, '语文']].forEach(t => {
        const items = collectOrphanNodes(t[1]);
        if (items.length) targets.push({ mode: t[0], label: t[2], books: t[1], items: items });
    });
    if (targets.length === 0) {
        showNotification('没有发现孤立词库节点', 'info');
        return;
    }

    let total = 0, lines = '';
    targets.forEach(t => {
        lines += `【${t.label}】
`;
        t.items.forEach((o, i) => {
            total++;
            const tail = o.words > 0 ? `（${o.words} 词）` : (o.children > 0 ? `（含 ${o.children} 个子项）` : '');
            lines += `  ${i + 1}. ${o.path}${tail}
`;
        });
    });
    if (!confirm(`发现 ${total} 个孤立词库节点（树上看不到、但搜索能搜到）：

${lines}
全部删除？（删除记录会同步到其他设备）`)) return;

    let removed = 0;
    targets.forEach(t => {
        t.items.forEach(o => {
            if (!o.shadowed) recordBookDeletion(o.path, t.mode);
            if (t.books[o.id]) {
                const n = DataManager.removeNodeCascade(t.books, o.id);
                if (n > 0) removed += n;
            }
        });
    });

    saveData();
    renderCustomWordBooks();
    showNotification(`已清理 ${removed} 个孤立词库节点`, 'success', 4000);
}

// 弹出创建文件夹对话框
function promptCreateFolder() {
    const customBooks = getCurrentCustomBooks();
    
    // 构建父文件夹选项（只能选根目录或一级文件夹）
    const folderOptions = Object.entries(customBooks)
        .filter(([id, item]) => item.type === 'root' || (item.type === 'folder' && item.parent === 'root'))
        .map(([id, item]) => `<option value="${id}">${item.name}</option>`)
        .join('');

    showCustomPrompt(
        '新建文件夹',
        `<p style="margin: 5px 0 5px;">保存位置：</p>
        <select id="folderParent" style="width: 100%; padding: 8px; margin-bottom: 10px;">
            <option value="root">根目录</option>
            ${folderOptions.replace('<option value="root">根目录</option>', '')}
        </select>
        <p style="margin: 5px 0 5px;">文件夹名称：</p>
        <input type="text" id="folderNameInput" placeholder="输入文件夹名称" style="width: 100%; padding: 8px;">`,
        function() {
            const parentId = document.getElementById('folderParent')?.value || 'root';
            const name = document.getElementById('folderNameInput')?.value || '';
            return createFolder(name, parentId);
        }
    );
}

// 移动词库/文件夹到指定位置
function moveItem(itemId, newParentId) {
    const customBooks = getCurrentCustomBooks();
    const item = customBooks[itemId];
    const newParent = customBooks[newParentId];
    
    if (!item || !newParent) {
        showNotification('无效的操作', 'error');
        return false;
    }
    
    // 不能移动到自己的子节点下
    function isDescendant(parentId, targetId) {
        const node = customBooks[parentId];
        if (!node || !node.children) return false;
        if (node.children.includes(targetId)) return true;
        return node.children.some(function(cid) { return isDescendant(cid, targetId); });
    }
    
    if (isDescendant(itemId, newParentId) || itemId === newParentId) {
        showNotification('不能移动到自身或子文件夹下', 'error');
        return false;
    }
    
    // 不能移动到book类型节点下
    if (newParent.type === 'book') {
        showNotification('不能移动到词库内', 'error');
        return false;
    }
    
    // 从原父节点移除
    if (item.parent && customBooks[item.parent]) {
        const oldParent = customBooks[item.parent];
        oldParent.children = oldParent.children.filter(id => id !== itemId);
    }
    
    // 添加到新父节点
    item.parent = newParentId;
    newParent.children.push(itemId);
    
    saveData();
    renderCustomWordBooks();
    showNotification(`已移动到"${newParent.name}"`, 'success');
    return true;
}

// 弹出移动位置对话框
function promptMoveItem(itemId) {
    const customBooks = getCurrentCustomBooks();
    const item = customBooks[itemId];
    
    if (!item) return;
    
    // 构建可选位置（排除自己和子节点）
    const availableParents = [];
    function collectParents(nodeId, depth, path) {
        const node = customBooks[nodeId];
        if (!node) return;
        
        // 排除自己
        if (nodeId === itemId) return;
        
        // 只允许移动到 root 或 folder 类型节点下（不能移动到 book 内）
        if (node.type === 'root' || node.type === 'folder') {
            availableParents.push({
                id: nodeId,
                name: (depth > 0 ? '  '.repeat(depth - 1) + '└ ' : '') + (node.type === 'root' ? '我的词库' : node.name),
                type: node.type
            });
        }
        
        if (node.children) {
            node.children.forEach(function(childId) { collectParents(childId, depth + 1, path + '/' + node.name); });
        }
    }
    collectParents('root', 0, '');
    
    const options = availableParents.map(p => 
        `<option value="${p.id}">${p.name}</option>`
    ).join('');
    
    const itemType = item.type === 'folder' ? '文件夹' : '词库';
    
    showCustomPrompt(
        `移动${itemType}`,
        `<p style="margin: 5px 0 5px;">选择新位置：</p>
        <select id="moveTargetParent" style="width: 100%; padding: 8px;">
            ${options}
        </select>`,
        function() {
            const newParentId = document.getElementById('moveTargetParent')?.value;
            if (newParentId) {
                return moveItem(itemId, newParentId);
            }
            return false;
        }
    );
}


// 重命名文件夹或词库
function renameItem(itemId) {
    const customBooks = getCurrentCustomBooks();
    const item = customBooks[itemId];

    if (!item || item.type === 'root') {
        return;
    }

    const itemType = item.type === 'folder' ? '文件夹' : '词库';
    const currentName = item.name;

    showCustomPrompt(
        `重命名${itemType}`,
        `<p style="margin:5px 0;">当前名称：${escapeHtml(currentName)}</p>
        <p style="margin:5px 0 5px;">新名称：</p>
        <input type="text" id="renameItemInput" value="${escapeHtml(currentName)}" style="width:100%;padding:8px;">`,
        function() {
            const newName = document.getElementById('renameItemInput')?.value || '';
            if (!newName.trim()) {
                showNotification('名称不能为空', 'error');
                return false;
            }
            if (newName.trim() === currentName) {
                return true; // 没有变化，直接关闭
            }

            // 检查同名冲突
            const parent = customBooks[item.parent];
            if (parent && parent.children) {
                const siblings = parent.children.filter(id => id !== itemId);
                const nameConflict = siblings.some(id => {
                    const sibling = customBooks[id];
                    return sibling && sibling.name === newName.trim();
                });
                if (nameConflict) {
                    showNotification('该位置已存在同名项', 'error');
                    return false;
                }
            }

            item.name = newName.trim();
            saveData();
            renderCustomWordBooks();
            showNotification(`${itemType}"${newName.trim()}"已重命名`, 'success');
            return true;
        }
    );
}

// 向上移动项目（在同级列表中）
function moveItemUp(itemId) {
    const customBooks = getCurrentCustomBooks();
    const item = customBooks[itemId];

    if (!item || !item.parent) return;

    const parent = customBooks[item.parent];
    if (!parent || !parent.children) return;

    const index = parent.children.indexOf(itemId);
    if (index <= 0) return; // 已在最前面

    // 交换位置
    parent.children[index] = parent.children[index - 1];
    parent.children[index - 1] = itemId;

    saveData();
    renderCustomWordBooks();
}

// 向下移动项目（在同级列表中）
function moveItemDown(itemId) {
    const customBooks = getCurrentCustomBooks();
    const item = customBooks[itemId];

    if (!item || !item.parent) return;

    const parent = customBooks[item.parent];
    if (!parent || !parent.children) return;

    const index = parent.children.indexOf(itemId);
    if (index < 0 || index >= parent.children.length - 1) return; // 已在最后面

    // 交换位置
    parent.children[index] = parent.children[index + 1];
    parent.children[index + 1] = itemId;

    saveData();
    renderCustomWordBooks();
}

// ==================== 工具函数 ====================


function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// 初始化应用
window.addEventListener('DOMContentLoaded', initApp);