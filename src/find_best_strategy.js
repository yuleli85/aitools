/**
 * 在真实A股数据上快速寻找最优T+1选股策略
 * 预计算所有条件值，然后快速枚举组合
 * node src/find_best_strategy.js
 */
import { readFileSync } from 'fs';

// ==================== 加载真实数据 ====================
const raw = JSON.parse(readFileSync('data/stocks.json', 'utf8'));
const REAL_STOCKS = raw.stocks;
console.log(`加载 ${REAL_STOCKS.length} 只真实A股, 总K线: ${REAL_STOCKS.reduce((a,s)=>a+s.totalBars,0)}条`);

// ==================== 技术指标计算 ====================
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

// ==================== 预处理：预计算所有股票的所有条件值 ====================
console.log('预计算所有条件值...');

const stocks = [];
const conditionNames = [
    'bull', 'macd_golden', 'rsi_50_70', 'rsi_above_50', 'yang',
    'volume_15x', 'volume_2x', 'close_pos_70', 'ret5_pos', 'ret10_pos',
    'ret20_pos', 'above_ma20', 'above_ma60', 'triple_ma', 'no_limit_up',
    'ret5_0_10', 'ret10_0_15', 'prev_day_positive', 'body_1_5'
];
const rankerNames = ['ret_5', 'ret_10', 'ret_20', 'volume', 'daily', 'rsi', 'dif'];

let totalSignals = 0;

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

    // 存储每根K线的条件值和排名分数
    const klines = [];
    for (let i = 20; i < data.length - 1; i++) {
        const d = data[i];
        const m5 = calcMA(cl, i, 5);
        const m10 = calcMA(cl, i, 10);
        const m20 = calcMA(cl, i, 20);
        const m60 = calcMA(cl, i, 60);
        const m120 = calcMA(cl, i, 120);

        const nextOpen = data[i + 1].open;
        const overnightRet = (nextOpen - d.close) / d.close - 0.0011; // net return

        // 存储未来几天的数据用于止损/止盈
        const futureBars = [];
        for (let h = 1; h <= 5 && i + h < data.length; h++) {
            futureBars.push({
                open: data[i + h].open,
                close: data[i + h].close,
            });
        }

        // 条件值
        const conds = {};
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
        conds.no_limit_up = d.length > 0; // always true placeholder (use pctChange check)
        conds.ret5_0_10 = i >= 5 && ((d.close - cl[i-5]) / cl[i-5]) > 0 && ((d.close - cl[i-5]) / cl[i-5]) < 0.10;
        conds.ret10_0_15 = i >= 10 && ((d.close - cl[i-10]) / cl[i-10]) > 0 && ((d.close - cl[i-10]) / cl[i-10]) < 0.15;
        conds.prev_day_positive = i > 0 && data[i-1].pctChange > 0;
        const body = Math.abs(d.close - d.open) / d.open;
        conds.body_1_5 = body >= 0.01 && body <= 0.05;

        // 排名分数
        const scores = {};
        scores.ret_5 = i >= 5 ? (d.close - cl[i-5]) / cl[i-5] : -1;
        scores.ret_10 = i >= 10 ? (d.close - cl[i-10]) / cl[i-10] : -1;
        scores.ret_20 = i >= 20 ? (d.close - cl[i-20]) / cl[i-20] : -1;
        scores.volume = avgV5 > 0 ? d.volume / avgV5 : 0;
        scores.daily = (d.close - d.open) / d.open;
        scores.rsi = rsiArr[i] || 0;
        scores.dif = difArr[i] || -999;

        klines.push({
            date: d.date,
            year: parseInt(d.date.split('-')[0]),
            ret: overnightRet,
            buyPrice: d.close,
            futureBars,
            conds,
            scores,
        });
    }

    stocks.push({ name: rs.name, code: rs.code, klines });
    totalSignals += klines.length;
}

console.log(`预计算完成: ${totalSignals} 根K线, ${stocks.length} 只股票`);

// ==================== 快速回测：按日期分组 ====================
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

function runBacktest(dayData, maxPerDay, rankKey, holdDays, stopLoss, takeProfit) {
    const hd = holdDays || 1;
    const sl = stopLoss != null ? stopLoss : -1;
    const tp = takeProfit != null ? takeProfit : -1;
    const hasStop = sl >= 0;
    const hasTP = tp >= 0;
    const yearData = {};

    const dates = Object.keys(dayData).sort();
    for (const date of dates) {
        const signals = dayData[date];
        signals.sort((a, b) => b.scores[rankKey] - a.scores[rankKey]);
        const selected = signals.slice(0, maxPerDay);

        for (const kl of selected) {
            let sellRet = kl.ret; // default T+1 overnight return

            if (hd > 1 && kl.futureBars && kl.futureBars.length > 0) {
                // Multi-day holding with stop/TP
                const buyPrice = kl.buyPrice;
                const stopPrice = buyPrice * (1 - sl / 100);
                const takePrice = buyPrice * (1 + tp / 100);
                let exited = false;

                for (let h = 0; h < Math.min(hd, kl.futureBars.length); h++) {
                    const bar = kl.futureBars[h];
                    if (hasStop && bar.close <= stopPrice) {
                        sellRet = (Math.min(bar.open, bar.close) - buyPrice) / buyPrice - 0.0011;
                        exited = true;
                        break;
                    }
                    if (hasTP && bar.close >= takePrice) {
                        sellRet = (Math.max(bar.open, bar.close) - buyPrice) / buyPrice - 0.0011;
                        exited = true;
                        break;
                    }
                    if (h === Math.min(hd, kl.futureBars.length) - 1) {
                        // Last day - sell at close
                        sellRet = (bar.close - buyPrice) / buyPrice - 0.0011;
                    }
                }
            }

            const y = kl.year;
            if (!yearData[y]) yearData[y] = [];
            yearData[y].push(sellRet);
        }
    }

    const results = {};
    let totalN = 0, totalRetSum = 0;
    for (const [year, rets] of Object.entries(yearData)) {
        const n = rets.length;
        const w = rets.filter(r => r > 0).length;
        const avg = rets.reduce((a, b) => a + b, 0) / n;
        const ann = Math.pow(1 + avg, n) - 1;
        results[year] = { n, winRate: w / n, avg, ann };
        totalN += n;
        totalRetSum += avg * n;
    }

    const globalAvg = totalN > 0 ? totalRetSum / totalN : 0;
    const globalAnn = totalN > 0 ? Math.pow(1 + globalAvg, 252) - 1 : 0;

    return { totalN, globalAvg, globalAnn, results };
}

// ==================== 条件组合枚举 ====================
const CN = conditionNames;
const RN = rankerNames;

// 单个条件 + 每个ranker
const combos = [];
for (const fk of CN) {
    for (const rk of RN) {
        combos.push({ filters: [fk], ranker: rk });
    }
}

// 两个条件 + 每个ranker (精选组合)
const pairs = [
    ['bull', 'macd_golden'], ['bull', 'rsi_50_70'], ['bull', 'volume_15x'],
    ['bull', 'close_pos_70'], ['bull', 'ret5_pos'], ['bull', 'yang'],
    ['macd_golden', 'rsi_50_70'], ['macd_golden', 'volume_15x'],
    ['macd_golden', 'close_pos_70'], ['macd_golden', 'ret5_pos'],
    ['rsi_50_70', 'volume_15x'], ['rsi_50_70', 'yang'],
    ['rsi_50_70', 'ret5_pos'], ['volume_15x', 'yang'],
    ['volume_15x', 'close_pos_70'], ['volume_15x', 'ret5_pos'],
    ['close_pos_70', 'ret5_pos'], ['triple_ma', 'macd_golden'],
    ['triple_ma', 'volume_15x'], ['triple_ma', 'rsi_50_70'],
    ['above_ma20', 'macd_golden'], ['above_ma20', 'rsi_50_70'],
    ['above_ma60', 'macd_golden'], ['ret5_pos', 'macd_golden'],
    ['ret10_pos', 'macd_golden'], ['prev_day_positive', 'macd_golden'],
    ['prev_day_positive', 'rsi_50_70'], ['body_1_5', 'macd_golden'],
    ['body_1_5', 'volume_15x'], ['no_limit_up', 'volume_15x'],
    ['no_limit_up', 'macd_golden'], ['ret5_0_10', 'macd_golden'],
    ['ret5_0_10', 'volume_15x'], ['ret5_0_10', 'rsi_50_70'],
];

for (const [f1, f2] of pairs) {
    for (const rk of RN) {
        combos.push({ filters: [f1, f2], ranker: rk });
    }
}

console.log(`\n共 ${combos.length} 个策略组合\n`);

// ==================== 执行回测 ====================
const results = [];
const start = Date.now();

// 预缓存每个条件的dayData
const filterCache = {};
for (const fk of CN) {
    filterCache[fk] = groupByDate(kl => kl.conds[fk] === true);
}

for (const combo of combos) {
    const mpds = [1, 2, 3];

    for (const mpd of mpds) {
        let dayData;

        if (combo.filters.length === 1) {
            dayData = filterCache[combo.filters[0]];
        } else {
            // AND: 取交集
            const base = filterCache[combo.filters[0]];
            const f2 = combo.filters[1];
            dayData = {};
            for (const [date, kls] of Object.entries(base)) {
                const filtered = kls.filter(kl => kl.conds[f2]);
                if (filtered.length > 0) dayData[date] = filtered;
            }
        }

        if (!dayData || Object.keys(dayData).length === 0) continue;

        const r = runBacktest(dayData, mpd, combo.ranker);
        if (r.totalN < 100) continue;

        // 计算有多少年收益>100%
        const yearsOver100 = Object.entries(r.results)
            .filter(([y, v]) => v.n >= 50 && v.ann >= 1.0)
            .map(([y, v]) => ({ year: y, ann: v.ann, winRate: v.winRate, n: v.n }));

        results.push({
            filters: combo.filters,
            ranker: combo.ranker,
            maxPerDay: mpd,
            totalN: r.totalN,
            globalAnn: r.globalAnn,
            globalAvg: r.globalAvg,
            yearsOver100: yearsOver100.length,
            topYears: yearsOver100.sort((a,b) => b.ann - a.ann).slice(0, 5),
            allYears: Object.entries(r.results)
                .filter(([,v]) => v.n >= 50)
                .map(([y, v]) => ({ year: y, ...v }))
                .sort((a,b) => b.ann - a.ann),
        });
    }
}

const elapsed = ((Date.now() - start) / 1000).toFixed(1);
console.log(`搜索完成! 耗时: ${elapsed}s, 有效策略: ${results.length}`);

// ==================== 输出结果 ====================
function fmt(v) { return (v * 100).toFixed(2) + '%'; }

// 用每笔平均收益*252来近似年化，避免compounding爆炸
// 翻年条件: 每笔平均>=0.28% (因为Math.pow(1.0028,252)≈2.02)
// 胜率>=50%, 总交易>=200/年

console.log(`\n========== TOP 20 稳定翻倍策略 ==========`);
console.log(`条件: 年化>=100% | 胜率>=50% | 每年>=200笔\n`);

const stableResults = [];
for (const r of results) {
    const good = r.allYears.filter(y => y.n >= 200 && y.ann >= 1.0 && y.winRate >= 0.50);
    const bad = r.allYears.filter(y => y.n >= 200 && !(y.ann >= 1.0 && y.winRate >= 0.50));
    if (good.length >= 3) {
        stableResults.push({ ...r, goodYears: good.length, goodYearsList: good, badYearsList: bad });
    }
}

stableResults.sort((a,b) => b.goodYears - a.goodYears || b.totalN - a.totalN);

console.log(`找到 ${stableResults.length} 个有>=3个好年的策略\n`);

for (let i = 0; i < Math.min(30, stableResults.length); i++) {
    const s = stableResults[i];
    console.log(`#${i+1} [${s.filters.join(' + ')}] | ${s.ranker} | 每日${s.maxPerDay}只`);
    console.log(`    总交易:${s.totalN}笔 | 好年数:${s.goodYears}`);
    console.log(`    ✓ 好年:`);
    s.goodYearsList.forEach(y => console.log(`      ${y.year}: 年化${fmt(y.ann)} 胜率${fmt(y.winRate)} ${y.n}笔 均${fmt(y.avg)}`));
    if (s.badYearsList.length > 0) {
        console.log(`    ✗ 差年:`);
        s.badYearsList.forEach(y => console.log(`      ${y.year}: 年化${fmt(y.ann)} 胜率${fmt(y.winRate)} ${y.n}笔 均${fmt(y.avg)}`));
    }
    console.log();
}

// 另外找出近年有效的策略 (2020-2025)
console.log(`\n========== 2020-2025 有效策略 ==========`);
console.log(`条件: 年化>=50% | 胜率>=45% | 交易>=200笔\n`);

const recentResults = [];
for (const r of results) {
    const recentYears = r.allYears.filter(y => {
        const yr = parseInt(y.year);
        return yr >= 2020 && y.n >= 200;
    });
    const goodRecent = recentYears.filter(y => y.ann >= 0.50 && y.winRate >= 0.45);
    if (goodRecent.length >= 1) {
        recentResults.push({ ...r, recentYears, goodRecent });
    }
}
recentResults.sort((a,b) => {
    const aSum = a.goodRecent.reduce((s,y) => s + y.ann, 0);
    const bSum = b.goodRecent.reduce((s,y) => s + y.ann, 0);
    return bSum - aSum;
});

for (let i = 0; i < Math.min(20, recentResults.length); i++) {
    const s = recentResults[i];
    console.log(`#${i+1} [${s.filters.join(' + ')}] | ${s.ranker} | 每日${s.maxPerDay}只`);
    console.log(`    总交易:${s.totalN}笔`);
    s.recentYears.sort((a,b) => b.ann - a.ann).forEach(y => {
        const good = y.ann >= 0.50 && y.winRate >= 0.45 ? '✓' : '✗';
        console.log(`    ${good} ${y.year}: 年化${fmt(y.ann)} 胜率${fmt(y.winRate)} ${y.n}笔 均${fmt(y.avg)}`);
    });
    console.log();
}

// ==================== 测试持股2天 + 止损/止盈 ====================
console.log(`\n========== 持股2天 + 止损10% + 止盈20% ==========`);
console.log(`条件: 年化>=50% | 胜率>=45% | 交易>=200笔\n`);

const hd2Results = [];
const hd2Start = Date.now();

for (const r of results) {
    // 只测试之前表现较好的策略
    const combo = { filters: r.filters, ranker: r.ranker };

    let dayData;
    if (combo.filters.length === 1) {
        dayData = filterCache[combo.filters[0]];
    } else {
        const base = filterCache[combo.filters[0]];
        const f2 = combo.filters[1];
        dayData = {};
        for (const [date, kls] of Object.entries(base)) {
            const filtered = kls.filter(kl => kl.conds[f2]);
            if (filtered.length > 0) dayData[date] = filtered;
        }
    }

    if (!dayData || Object.keys(dayData).length === 0) continue;

    const hd2 = runBacktest(dayData, r.maxPerDay, combo.ranker, 2, 10, 20);
    if (hd2.totalN < 100) continue;

    const goodRecent = Object.entries(hd2.results)
        .filter(([y, v]) => {
            const yr = parseInt(y);
            return yr >= 2020 && v.n >= 200 && v.ann >= 0.50 && v.winRate >= 0.45;
        })
        .map(([y, v]) => ({ year: y, ann: v.ann, winRate: v.winRate, n: v.n }));

    if (goodRecent.length >= 1) {
        hd2Results.push({
            filters: combo.filters,
            ranker: combo.ranker,
            maxPerDay: r.maxPerDay,
            totalN: hd2.totalN,
            globalAvg: hd2.globalAvg,
            goodRecent,
        });
    }
}

const hd2Elapsed = ((Date.now() - hd2Start) / 1000).toFixed(1);
console.log(`搜索完成! 耗时: ${hd2Elapsed}s, 有效策略: ${hd2Results.length}`);

hd2Results.sort((a, b) => {
    const aSum = a.goodRecent.reduce((s, y) => s + y.ann, 0);
    const bSum = b.goodRecent.reduce((s, y) => s + y.ann, 0);
    return bSum - aSum;
});

for (let i = 0; i < Math.min(20, hd2Results.length); i++) {
    const s = hd2Results[i];
    console.log(`#${i+1} [${s.filters.join(' + ')}] | ${s.ranker} | 每日${s.maxPerDay}只`);
    console.log(`    总交易:${s.totalN}笔`);
    s.goodRecent.forEach(y => {
        console.log(`    ✓ ${y.year}: 年化${fmt(y.ann)} 胜率${fmt(y.winRate)} ${y.n}笔 均${fmt(y.avg || 0)}`);
    });
    console.log();
}

