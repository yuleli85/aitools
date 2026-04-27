/**
 * 穷举搜索 T+1 胜率 > 80% 的策略
 * 测试所有单条件、双条件、三条件组合
 * node src/find_80pct.js
 */
import { readFileSync, writeFileSync } from 'fs';

const raw = JSON.parse(readFileSync('data/stocks.json', 'utf8'));
const REAL_STOCKS = raw.stocks;
console.log(`加载 ${REAL_STOCKS.length} 只A股, 总K线: ${REAL_STOCKS.reduce((a,s)=>a+s.totalBars,0)}条`);

// ==================== 技术指标 ====================
function calcMA(closes, idx, period) {
    if (idx < period - 1) return null;
    let s = 0;
    for (let j = idx - period + 1; j <= idx; j++) s += closes[j];
    return s / period;
}

function calcEMA(arr, period) {
    const k = 2 / (period + 1);
    const r = [arr[0]];
    for (let i = 1; i < arr.length; i++) r.push(arr[i] * k + r[i - 1] * (1 - k));
    return r;
}

function calcRSI(closes, idx, period = 14) {
    if (idx < period) return null;
    let g = 0, l = 0;
    for (let i = idx - period + 1; i <= idx; i++) {
        const ret = (closes[i] - closes[i - 1]) / closes[i - 1];
        if (ret > 0) g += ret; else l -= ret;
    }
    return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}

// ==================== 更广泛的条件库 ====================
// 新增：大幅下跌、连跌、跳空高开/低开、缩量等条件

const stocks = [];
const CONDITION_NAMES = [
    // 原始条件
    'bull', 'macd_golden', 'rsi_50_70', 'rsi_above_50', 'yang',
    'volume_15x', 'volume_2x', 'close_pos_70', 'ret5_pos', 'ret10_pos',
    'ret20_pos', 'above_ma20', 'above_ma60', 'triple_ma', 'no_limit_up',
    'ret5_0_10', 'ret10_0_15', 'prev_day_positive', 'body_1_5',
    // 新增条件
    'big_drop_3pct', 'big_drop_5pct', 'consec_down_2', 'consec_down_3',
    'gap_up_2pct', 'gap_down_2pct', 'volume_shrink', 'rsi_below_30',
    'rsi_below_40', 'near_ma20', 'near_ma60', 'hammer', 'doji',
    'long_lower_shadow', 'prev_day_yang', 'prev_prev_day_down',
    'market_bull_day', 'price_above_ma120', 'ma20_up', 'ma5_cross_ma10',
    'ret3_neg', 'ret7_pos', 'vol_price_div', 'close_near_high',
];

const RANKER_NAMES = ['ret_5', 'ret_10', 'ret_20', 'volume', 'daily', 'rsi', 'dif'];

for (const rs of REAL_STOCKS) {
    const data = rs.bars;
    const cl = data.map(b => b.close);
    const vl = data.map(b => b.volume);
    const ema12 = calcEMA(cl, 12);
    const ema26 = calcEMA(cl, 26);
    const difArr = ema12.map((v, i) => v - ema26[i]);
    const deaArr = calcEMA(difArr, 9);
    const rsiArr = [];
    for (let i = 0; i < data.length; i++) rsiArr.push(calcRSI(cl, i));

    const klines = [];
    for (let i = 20; i < data.length - 1; i++) {
        const d = data[i];
        const m5 = calcMA(cl, i, 5);
        const m10 = calcMA(cl, i, 10);
        const m20 = calcMA(cl, i, 20);
        const m60 = calcMA(cl, i, 60);
        const m120 = calcMA(cl, i, 120);

        const nextOpen = data[i + 1].open;
        const netRet = (nextOpen - d.close) / d.close - 0.0011;

        const conds = {};
        // 原始条件
        conds.bull = m20 && m60 && m120 && d.close > m20 && m20 > m60 && m60 > m120;
        conds.macd_golden = difArr[i] > deaArr[i] && deaArr[i] > 0;
        conds.rsi_50_70 = rsiArr[i] && rsiArr[i] >= 50 && rsiArr[i] <= 70;
        conds.rsi_above_50 = rsiArr[i] && rsiArr[i] > 50;
        conds.yang = d.close > d.open;
        const avgV5 = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
        conds.volume_15x = avgV5 > 0 && d.volume >= avgV5 * 1.5;
        conds.volume_2x = avgV5 > 0 && d.volume >= avgV5 * 2;
        const range = d.high - d.low;
        conds.close_pos_70 = range > 0 && (d.close - d.low) / range >= 0.7;
        conds.ret5_pos = i >= 5 && (d.close - cl[i-5]) / cl[i-5] > 0;
        conds.ret10_pos = i >= 10 && (d.close - cl[i-10]) / cl[i-10] > 0;
        conds.ret20_pos = i >= 20 && (d.close - cl[i-20]) / cl[i-20] > 0;
        conds.above_ma20 = m20 && d.close > m20;
        conds.above_ma60 = m60 && d.close > m60;
        conds.triple_ma = m5 && m10 && m5 > m10 && m10 > m20;
        conds.no_limit_up = Math.abs(d.pctChange) < 9.5;
        conds.ret5_0_10 = i >= 5 && ((d.close - cl[i-5]) / cl[i-5]) > 0 && ((d.close - cl[i-5]) / cl[i-5]) < 0.10;
        conds.ret10_0_15 = i >= 10 && ((d.close - cl[i-10]) / cl[i-10]) > 0 && ((d.close - cl[i-10]) / cl[i-10]) < 0.15;
        conds.prev_day_positive = i > 0 && data[i-1].pctChange > 0;
        const body = Math.abs(d.close - d.open) / d.open;
        conds.body_1_5 = body >= 0.01 && body <= 0.05;

        // 新增条件
        conds.big_drop_3pct = d.pctChange <= -3;
        conds.big_drop_5pct = d.pctChange <= -5;
        conds.consec_down_2 = i >= 2 && data[i-1].pctChange < 0 && data[i].pctChange < 0;
        conds.consec_down_3 = i >= 3 && data[i-1].pctChange < 0 && data[i-2].pctChange < 0 && data[i].pctChange < 0;
        const prevGap = i > 0 ? (d.open - data[i-1].close) / data[i-1].close : 0;
        conds.gap_up_2pct = prevGap >= 0.02;
        conds.gap_down_2pct = prevGap <= -0.02;
        conds.volume_shrink = avgV5 > 0 && d.volume < avgV5 * 0.5;
        conds.rsi_below_30 = rsiArr[i] && rsiArr[i] < 30;
        conds.rsi_below_40 = rsiArr[i] && rsiArr[i] < 40;
        conds.near_ma20 = m20 && Math.abs(d.close - m20) / m20 < 0.02;
        conds.near_ma60 = m60 && Math.abs(d.close - m60) / m60 < 0.02;
        const lowerShadow = (Math.min(d.open, d.close) - d.low) / d.close;
        const upperShadow = (d.high - Math.max(d.open, d.close)) / d.close;
        conds.hammer = lowerShadow > 2 * body && upperShadow < body * 0.3;
        conds.doji = body < 0.005;
        conds.long_lower_shadow = lowerShadow > 0.02;
        conds.prev_day_yang = i > 0 && data[i-1].close > data[i-1].open;
        conds.prev_prev_day_down = i >= 2 && data[i-2].close < data[i-2].open;
        conds.market_bull_day = d.pctChange > 1; // 大盘上涨日（个股涨幅>1%作为代理）
        conds.price_above_ma120 = m120 && d.close > m120;
        conds.ma20_up = m20 && i >= 5 && m20 > calcMA(cl, i-5, 20);
        conds.ma5_cross_ma10 = m5 && m10 && i >= 1 && m5 > m10 && calcMA(cl, i-1, 5) <= calcMA(cl, i-1, 10);
        conds.ret3_neg = i >= 3 && (d.close - cl[i-3]) / cl[i-3] < 0;
        conds.ret7_pos = i >= 7 && (d.close - cl[i-7]) / cl[i-7] > 0;
        conds.vol_price_div = avgV5 > 0 && d.volume < avgV5 * 0.7 && d.close > cl[i-5];
        conds.close_near_high = d.close >= d.high * 0.99;

        const scores = {};
        scores.ret_5 = i >= 5 ? (d.close - cl[i-5]) / cl[i-5] : -1;
        scores.ret_10 = i >= 10 ? (d.close - cl[i-10]) / cl[i-10] : -1;
        scores.ret_20 = i >= 20 ? (d.close - cl[i-20]) / cl[i-20] : -1;
        scores.volume = avgV5 > 0 ? d.volume / avgV5 : 0;
        scores.daily = (d.close - d.open) / d.open;
        scores.rsi = rsiArr[i] || 0;
        scores.dif = difArr[i] || -999;

        klines.push({ date: d.date, year: parseInt(d.date.split('-')[0]), ret: netRet, conds, scores });
    }
    stocks.push({ name: rs.name, code: rs.code, klines });
}

const totalKlines = stocks.reduce((a,s) => a + s.klines.length, 0);
console.log(`预计算完成: ${totalKlines} 根K线`);

// ==================== 回测 ====================
function groupByDate(filterFn) {
    const dayData = {};
    for (const stock of stocks) {
        for (const kl of stock.klines) {
            if (!filterFn(kl)) continue;
            if (!dayData[kl.date]) dayData[kl.date] = [];
            dayData[kl.date].push(kl);
        }
    }
    return dayData;
}

function testStrategy(dayData, maxPerDay, rankKey, minTrades = 100) {
    const dates = Object.keys(dayData).sort();
    let wins = 0, total = 0;
    const yearData = {};

    for (const date of dates) {
        const signals = dayData[date];
        signals.sort((a, b) => b.scores[rankKey] - a.scores[rankKey]);
        const selected = signals.slice(0, maxPerDay);

        for (const kl of selected) {
            total++;
            const w = kl.ret > 0 ? 1 : 0;
            wins += w;
            if (!yearData[kl.year]) yearData[kl.year] = { wins: 0, total: 0 };
            yearData[kl.year].wins += w;
            yearData[kl.year].total++;
        }
    }

    if (total < minTrades) return null;

    const winRate = wins / total;
    const yearBreakdown = Object.entries(yearData)
        .map(([year, v]) => ({ year, winRate: v.wins / v.total, n: v.total }))
        .sort((a,b) => a.year.localeCompare(b.year));

    return { winRate, total, wins, yearBreakdown };
}

// ==================== 穷举搜索 ====================
const CN = CONDITION_NAMES;
const RN = RANKER_NAMES;
const MPDS = [1, 2, 3];
const MIN_TRADES = 200;

console.log('\n===== 穷举搜索: 单条件、双条件、三条件 =====');
console.log(`条件数: ${CN.length}, Ranker: ${RN.length}, MPD: ${MPDS.length}`);
console.log(`最小交易数: ${MIN_TRADES}\n`);

const candidates = [];
const start = Date.now();

// 预缓存
const filterCache = {};
for (const fk of CN) {
    filterCache[fk] = groupByDate(kl => kl.conds[fk] === true);
}

// --- 单条件 ---
let tested = 0;
for (const fk of CN) {
    for (const rk of RN) {
        for (const mpd of MPDS) {
            tested++;
            const dd = filterCache[fk];
            if (!dd || Object.keys(dd).length === 0) continue;
            const r = testStrategy(dd, mpd, rk, MIN_TRADES);
            if (r && r.winRate >= 0.65) { // 记录65%以上
                candidates.push({ type: 'single', filters: [fk], ranker: rk, maxPerDay: mpd, ...r });
            }
        }
    }
}

// --- 双条件 ---
for (let i = 0; i < CN.length; i++) {
    for (let j = i + 1; j < CN.length; j++) {
        const f1 = CN[i], f2 = CN[j];
        const base = filterCache[f1];
        if (!base) continue;
        const dd = {};
        for (const [date, kls] of Object.entries(base)) {
            const filtered = kls.filter(kl => kl.conds[f2]);
            if (filtered.length > 0) dd[date] = filtered;
        }
        if (Object.keys(dd).length === 0) continue;

        for (const rk of RN) {
            for (const mpd of MPDS) {
                tested++;
                const r = testStrategy(dd, mpd, rk, MIN_TRADES);
                if (r && r.winRate >= 0.65) {
                    candidates.push({ type: 'pair', filters: [f1, f2], ranker: rk, maxPerDay: mpd, ...r });
                }
            }
        }
    }
}

// --- 三条件（精选，只测试胜率较高的双条件的超集）---
const topPairs = candidates
    .filter(c => c.type === 'pair' && c.winRate >= 0.70)
    .slice(0, 30);

for (const pair of topPairs) {
    const baseDD = {};
    const dd = {};
    const base = filterCache[pair.filters[0]];
    if (!base) continue;
    for (const [date, kls] of Object.entries(base)) {
        const filtered = kls.filter(kl => kl.conds[pair.filters[1]]);
        if (filtered.length > 0) dd[date] = filtered;
    }
    if (Object.keys(dd).length === 0) continue;

    for (const f3 of CN) {
        if (pair.filters.includes(f3)) continue;
        const dd3 = {};
        for (const [date, kls] of Object.entries(dd)) {
            const filtered = kls.filter(kl => kl.conds[f3]);
            if (filtered.length > 0) dd3[date] = filtered;
        }
        if (Object.keys(dd3).length === 0) continue;

        for (const rk of RN) {
            for (const mpd of MPDS) {
                tested++;
                const r = testStrategy(dd3, mpd, rk, MIN_TRADES);
                if (r && r.winRate >= 0.65) {
                    candidates.push({ type: 'triple', filters: [...pair.filters, f3], ranker: rk, maxPerDay: mpd, ...r });
                }
            }
        }
    }
}

const elapsed = ((Date.now() - start) / 1000).toFixed(1);
console.log(`测试了 ${tested} 个组合, 耗时 ${elapsed}s`);
console.log(`找到胜率>=65%的策略: ${candidates.length} 个\n`);

// ==================== 输出结果 ====================
function fmt(v) { return (v * 100).toFixed(2) + '%'; }

// 按胜率排序
candidates.sort((a, b) => b.winRate - a.winRate || b.total - a.total);

console.log(`\n========== TOP 30 最高胜率策略 ==========\n`);
for (let i = 0; i < Math.min(30, candidates.length); i++) {
    const s = candidates[i];
    console.log(`#${i+1} [${s.filters.join(' + ')}] | ${s.ranker} | 每日${s.maxPerDay}只`);
    console.log(`    胜率: ${fmt(s.winRate)} | 交易: ${s.total}笔 | 盈利: ${s.wins}笔`);
    console.log(`    逐年: ${s.yearBreakdown.map(y => y.year + ':' + fmt(y.winRate) + '(' + y.n + ')').join(' | ')}`);
    console.log();
}

// 特别关注2020-2025年
console.log(`\n========== 2020-2025 胜率最高的策略 ==========\n`);
const recent = candidates
    .map(c => {
        const recentYears = c.yearBreakdown.filter(y => {
            const yr = parseInt(y.year);
            return yr >= 2020 && yr <= 2025;
        });
        const recentTotal = recentYears.reduce((s, y) => s + y.total, 0);
        const recentWins = recentYears.reduce((s, y) => s + Math.round(y.winRate * y.total), 0);
        const recentWR = recentTotal > 0 ? recentWins / recentTotal : 0;
        return { ...c, recentWR, recentTotal, recentYears };
    })
    .filter(c => c.recentTotal >= 100)
    .sort((a, b) => b.recentWR - a.recentWR);

for (let i = 0; i < Math.min(20, recent.length); i++) {
    const s = recent[i];
    console.log(`#${i+1} [${s.filters.join(' + ')}] | ${s.ranker} | 每日${s.maxPerDay}只`);
    console.log(`    2020-2025胜率: ${fmt(s.recentWR)} | 交易: ${s.recentTotal}笔`);
    console.log(`    逐年: ${s.recentYears.map(y => y.year + ':' + fmt(y.winRate) + '(' + y.n + ')').join(' | ')}`);
    console.log();
}

// 保存所有候选策略
writeFileSync('data/strategy_candidates.json', JSON.stringify(candidates, null, 2));
console.log(`\n所有候选策略已保存到 data/strategy_candidates.json`);
