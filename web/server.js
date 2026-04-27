#!/usr/bin/env node
/**
 * A股 T+1 选股回测 Web Server
 * node web/server.js
 */
import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(join(__dirname, 'public')));

// ==================== 加载真实A股数据 ====================
let REAL_STOCKS = [];
const dataPath = join(__dirname, '..', 'data', 'stocks.json');
if (existsSync(dataPath)) {
    try {
        const raw = JSON.parse(readFileSync(dataPath, 'utf8'));
        REAL_STOCKS = raw.stocks || [];
        console.log(`Loaded ${REAL_STOCKS.length} real A-share stocks from data/stocks.json`);
        console.log(`  Total bars: ${REAL_STOCKS.reduce((a,s) => a + s.totalBars, 0)}`);
    } catch(e) {
        console.log('Failed to load real data, will use simulated data:', e.message);
    }
} else {
    console.log('No real data found at data/stocks.json, will use simulated data');
}

// ==================== 回测引擎 ====================

function seededRand(seed) {
    let s = seed;
    return () => { s = (s * 16807 + 12345) % 2147483647; return (s % 10000) / 10000; };
}

function randn(rng) {
    let u = rng(), v = rng();
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const REGIMES = [
    ["2005-06-01", "2007-10-31",  0.010, 0.020, 0.35, 0.02, "超级牛市"],
    ["2007-11-01", "2008-10-31", -0.008, 0.030, 0.30, 0.00, "金融危机"],
    ["2008-11-01", "2009-07-31",  0.006, 0.018, 0.35, 0.01, "四万亿反弹"],
    ["2010-01-01", "2013-06-30", -0.001, 0.015, 0.30, 0.005,"漫长熊市"],
    ["2014-06-01", "2015-06-12",  0.005, 0.022, 0.40, 0.015,"杠杆牛市"],
    ["2015-06-13", "2016-01-31", -0.006, 0.035, 0.30, 0.005,"股灾"],
    ["2016-02-01", "2017-12-31",  0.0005,0.010, 0.25, 0.005,"价值投资"],
    ["2018-01-01", "2018-12-31", -0.001, 0.018, 0.30, 0.005,"贸易战"],
    ["2019-01-01", "2021-02-18",  0.0015,0.015, 0.30, 0.01, "核心资产牛"],
    ["2021-02-19", "2024-01-31", -0.001, 0.015, 0.30, 0.005,"调整下跌"],
    ["2024-02-01", "2024-09-23",  0.0,   0.012, 0.25, 0.005,"震荡市"],
    ["2024-09-24", "2024-10-08",  0.015, 0.025, 0.40, 0.03, "政策牛"],
    ["2024-10-09", "2024-12-31", -0.0005,0.015,0.30, 0.008,"震荡"],
    ["2025-01-01", "2025-04-06",  0.001, 0.013, 0.30, 0.008,"慢牛"],
    ["2025-04-07", "2025-05-12", -0.005, 0.025, 0.30, 0.00, "关税恐慌"],
    ["2025-05-13", "2026-01-01",  0.002, 0.014, 0.32, 0.01, "结构性行情"],
];

function getRegime(dateStr) {
    for (const [s, e, dr, vl, ov, zp, nm] of REGIMES) {
        if (dateStr >= s && dateStr <= e) return { drift:dr, vol:vl, overnightPct:ov, ztProb:zp, name:nm };
    }
    return { drift:0.0003, vol:0.015, overnightPct:0.30, ztProb:0.005, name:"正常" };
}

function isInBull(dateStr) {
    return [
        ["2005-06-01","2007-10-31"],["2008-11-01","2009-07-31"],
        ["2014-06-01","2015-06-12"],["2019-01-01","2021-02-18"]
    ].some(([s,e]) => dateStr >= s && dateStr <= e);
}

function generateStock(seed, startYear, endYear) {
    const rng = seededRand(seed);
    const data = [];
    const startDate = new Date(startYear, 0, 1);
    const endDate = new Date(endYear, 11, 31);
    let currentDate = new Date(startDate);
    let price = 8 + rng() * 40;
    const isTheme = rng() < 0.3;
    const beta = 0.7 + rng() * 0.8;
    let trendState = 0, trendDur = 0, trendTarget = 20 + Math.floor(rng() * 80);
    let recentRets = [];

    while (currentDate <= endDate) {
        const dow = currentDate.getDay();
        if (dow !== 0 && dow !== 6) {
            const dateStr = currentDate.toISOString().split("T")[0];
            const st = getRegime(dateStr);

            // 趋势状态机
            trendDur++;
            if (trendDur > trendTarget) {
                const tm = [
                    [0.6, 0.3, 0, 0.1, 0],
                    [0.1, 0.5, 0.2, 0.2, 0],
                    [0, 0.1, 0.1, 0.8, 0],
                    [0.2, 0, 0, 0, 0.8],
                    [0.2, 0, 0, 0, 0.8],
                ];
                const row = tm[trendState];
                const r = rng();
                let c = 0;
                for (let ns = 0; ns < 5; ns++) {
                    c += row[ns];
                    if (r < c) { trendState = ns; break; }
                }
                trendDur = 0;
                trendTarget = 20 + Math.floor(rng() * 80);
            }

            let td = [0, st.drift*1.5+0.003, st.drift*2+0.006, -0.002, st.drift*1.5-0.003][trendState];
            if (recentRets.length >= 5) {
                const r5 = recentRets.slice(-5).reduce((a,b)=>a+b,0);
                if (r5 > 0.15) td -= 0.005;
                if (r5 < -0.12) td += 0.004;
            }
            td *= beta;

            let overnightRet = td * st.overnightPct + st.vol * 0.5 * beta * randn(rng);
            let intradayRet = td * (1 - st.overnightPct) + st.vol * 0.5 * beta * randn(rng);

            const ztProb = st.ztProb * (trendState >= 1 ? 3 : 1) * (isTheme ? 4 : 1);
            const isZT = rng() < ztProb && trendState >= 1;

            let openPrice, closePrice;
            if (isZT) {
                const gapPct = rng() < 0.3 ? 0.098 : (0.005 + rng() * 0.04);
                openPrice = price * (1 + gapPct);
                overnightRet = gapPct;
                closePrice = price * 1.098;
                intradayRet = (closePrice - openPrice) / openPrice;
            } else {
                openPrice = price * (1 + overnightRet);
                closePrice = openPrice * (1 + intradayRet);
            }

            const fullRet = (closePrice - price) / price;
            const absR = Math.abs(fullRet);
            const volM = absR > 0.05 ? 3+rng()*3 : absR > 0.03 ? 2+rng()*2 : absR > 0.01 ? 1.2+rng()*1.5 : 0.5+rng()*1.5;
            const volume = Math.floor(5e7 * volM);

            let highPrice, lowPrice;
            if (isZT) {
                highPrice = closePrice; lowPrice = openPrice;
            } else {
                highPrice = Math.max(openPrice, closePrice) * (1 + Math.abs(randn(rng)) * 0.005);
                lowPrice = Math.min(openPrice, closePrice) * (1 - Math.abs(randn(rng)) * 0.005);
            }

            data.push({
                date: dateStr,
                open: +openPrice.toFixed(2),
                high: +highPrice.toFixed(2),
                low: +lowPrice.toFixed(2),
                close: +closePrice.toFixed(2),
                return: +fullRet.toFixed(6),
                overnightReturn: +overnightRet.toFixed(6),
                volume,
                bull: isInBull(dateStr),
            });

            price = closePrice;
            recentRets.push(fullRet);
            if (recentRets.length > 20) recentRets.shift();
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }
    return data;
}

// 技术指标
function calcMA(closes, idx, period) {
    if (idx < period-1) return null;
    let s = 0;
    for (let j = idx-period+1; j <= idx; j++) s += closes[j];
    return s / period;
}

function calcEMA(arr, period) {
    const k = 2/(period+1);
    const r = [arr[0]];
    for (let i = 1; i < arr.length; i++) r.push(arr[i]*k + r[i-1]*(1-k));
    return r;
}

function calcRSI(closes, idx, period=14) {
    if (idx < period) return null;
    let g = 0, l = 0;
    for (let i = idx-period+1; i <= idx; i++) {
        const ret = (closes[i] - closes[i-1]) / closes[i-1];
        if (ret > 0) g += ret; else l -= ret;
    }
    return l === 0 ? 100 : 100 - 100/(1 + g/l);
}

// 条件过滤
function buildFilter(conditions) {
    return (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, rsiArr, i) => {
        for (const c of conditions) {
            if (!c.enabled) continue;
            try {
                switch (c.id) {
                    case 'bull': {
                        if (!m20[i] || !m60[i] || !m120[i]) return false;
                        if (d[i].close <= m20[i] || m20[i] <= m60[i] || m60[i] <= m120[i]) return false;
                        break;
                    }
                    case 'prev_gain': {
                        const val = c.value != null ? c.value : 1.5;
                        if (d[i-1].return <= val / 100) return false;
                        break;
                    }
                    case 'yang_line': {
                        if (d[i].close <= d[i].open) return false;
                        break;
                    }
                    case 'volume': {
                        const val = c.value != null ? c.value : 1.5;
                        const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        if (avgV === 0 || d[i].volume < avgV * val) return false;
                        break;
                    }
                    case 'close_high': {
                        const val = c.value != null ? c.value : 0.65;
                        const range = d[i].high - d[i].low;
                        if (range > 0 && (d[i].close - d[i].low) / range <= val) return false;
                        break;
                    }
                    case 'macd': {
                        if (dif[i] <= dea[i] || dea[i] <= 0) return false;
                        break;
                    }
                    case 'triple_ma': {
                        if (!m5[i] || !m10[i] || m5[i] <= m10[i] || m10[i] <= m20[i]) return false;
                        break;
                    }
                    case 'rsi': {
                        const rsi = rsiArr[i];
                        const mn = c.min != null ? c.min : 50;
                        const mx = c.max != null ? c.max : 70;
                        if (!rsi || rsi < mn || rsi > mx) return false;
                        break;
                    }
                    case 'ret_20': {
                        if (i < 20) return false;
                        const ret20 = (d[i].close - cl[i-20]) / cl[i-20];
                        const mn = (c.min != null ? c.min : 0) / 100;
                        const mx = (c.max != null ? c.max : 100) / 100;
                        if (ret20 <= mn || ret20 >= mx) return false;
                        break;
                    }
                    case 'body': {
                        const body = Math.abs(d[i].close - d[i].open) / d[i].open;
                        const mn = (c.min != null ? c.min : 0) / 100;
                        const mx = (c.max != null ? c.max : 100) / 100;
                        if (body < mn || body > mx) return false;
                        break;
                    }
                    case 'no_limit_up': {
                        if (d[i].return > 0.095) return false;
                        break;
                    }
                    case 'rsi_above_50': {
                        const rsi = rsiArr[i];
                        if (!rsi || rsi <= 50) return false;
                        break;
                    }
                    case 'above_ma20': {
                        if (!m20[i] || d[i].close <= m20[i]) return false;
                        break;
                    }
                    case 'above_ma60': {
                        if (!m60[i] || d[i].close <= m60[i]) return false;
                        break;
                    }
                    case 'ret5_pos': {
                        if (i < 5 || (d[i].close - cl[i-5]) / cl[i-5] <= 0) return false;
                        break;
                    }
                    case 'ret10_pos': {
                        if (i < 10 || (d[i].close - cl[i-10]) / cl[i-10] <= 0) return false;
                        break;
                    }
                    case 'ret20_pos': {
                        if (i < 20 || (d[i].close - cl[i-20]) / cl[i-20] <= 0) return false;
                        break;
                    }
                    case 'ret5_range': {
                        if (i < 5) return false;
                        const ret5 = (d[i].close - cl[i-5]) / cl[i-5];
                        const mn = (c.min != null ? c.min : 0) / 100;
                        const mx = (c.max != null ? c.max : 10) / 100;
                        if (ret5 < mn || ret5 > mx) return false;
                        break;
                    }
                    case 'ret10_range': {
                        if (i < 10) return false;
                        const ret10 = (d[i].close - cl[i-10]) / cl[i-10];
                        const mn = (c.min != null ? c.min : 0) / 100;
                        const mx = (c.max != null ? c.max : 15) / 100;
                        if (ret10 < mn || ret10 > mx) return false;
                        break;
                    }
                    case 'prev_day_positive': {
                        if (i < 1 || d[i-1].return <= 0) return false;
                        break;
                    }
                    case 'gap_up_2pct': {
                        const gapThreshold = c.value != null ? c.value / 100 : 0.02;
                        if (i < 1) return false;
                        const gap = (d[i].open - d[i-1].close) / d[i-1].close;
                        if (gap < gapThreshold) return false;
                        break;
                    }
                    case 'volume_shrink': {
                        const volRatio = c.value != null ? c.value : 0.5;
                        const avgV5 = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        if (avgV5 <= 0 || d[i].volume >= avgV5 * volRatio) return false;
                        break;
                    }
                    case 'doji': {
                        const dojiThreshold = c.value != null ? c.value / 100 : 0.005;
                        const body = Math.abs(d[i].close - d[i].open) / d[i].open;
                        if (body >= dojiThreshold) return false;
                        break;
                    }
                    case 'zf_range': {
                        // 当日涨幅范围（%）
                        if (i < 1) return false;
                        const zf = (d[i].close - d[i-1].close) / d[i-1].close * 100;
                        const mn = c.min != null ? c.min : 3;
                        const mx = c.max != null ? c.max : 8;
                        if (zf < mn || zf > mx) return false;
                        break;
                    }
                    case 'close_below': {
                        // 收盘涨幅低于某值（%）
                        if (i < 1) return false;
                        const zf = (d[i].close - d[i-1].close) / d[i-1].close * 100;
                        const mx = c.value != null ? c.value : 8.5;
                        if (zf >= mx) return false;
                        break;
                    }
                    case 'upper_shadow': {
                        // 上影线 > 某值（%）
                        const threshold = c.value != null ? c.value / 100 : 0.015;
                        const range = d[i].high - d[i].close;
                        if (range / d[i].close < threshold) return false;
                        break;
                    }
                    case 'vol_ratio_max': {
                        // 量比上限
                        const maxVol = c.value != null ? c.value : 3.5;
                        const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        if (avgV > 0 && d[i].volume / avgV > maxVol) return false;
                        break;
                    }
                    case 'vol_ratio_range': {
                        // 量比范围
                        const mn = c.min != null ? c.min : 1.3;
                        const mx = c.max != null ? c.max : 3.5;
                        const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        if (avgV === 0) return false;
                        const ratio = d[i].volume / avgV;
                        if (ratio < mn || ratio > mx) return false;
                        break;
                    }
                    case 'gap_range': {
                        // 跳空缺口范围（%）
                        if (i < 1) return false;
                        const gap = (d[i].low - d[i-1].high) / d[i-1].high * 100;
                        const mn = c.min != null ? c.min : 0.3;
                        const mx = c.max != null ? c.max : 2.5;
                        if (gap < mn || gap > mx) return false;
                        break;
                    }
                    case 'zt_gene': {
                        // 涨停基因：近N天内有涨停
                        const lookback = c.value != null ? c.value : 3;
                        const threshold = c.threshold != null ? c.threshold / 100 : 0.095;
                        let found = false;
                        for (let k = Math.max(0, i - lookback + 1); k <= i; k++) {
                            if (d[k].return >= threshold) { found = true; break; }
                        }
                        if (!found) return false;
                        break;
                    }
                    case 'amount_ok': {
                        // 流动性：日均成交额 > 某值（亿）
                        const minAmount = c.value != null ? c.value * 1e8 : 1.5e8;
                        if (i < 20) return false;
                        let totalAmount = 0;
                        for (let k = i - 19; k <= i; k++) {
                            totalAmount += d[k].close * d[k].volume;
                        }
                        const avg = totalAmount / 20;
                        if (avg < minAmount) return false;
                        break;
                    }
                    case 'ret_20_range': {
                        // 20日涨幅范围（%）
                        if (i < 20) return false;
                        const ret20 = (d[i].close - cl[i-20]) / cl[i-20] * 100;
                        const mn = c.min != null ? c.min : 0;
                        const mx = c.max != null ? c.max : 25;
                        if (ret20 < mn || ret20 > mx) return false;
                        break;
                    }
                }
            } catch(e) { return false; }
        }
        return true;
    };
}

// 构建验证函数：返回每笔交易实际满足的条件值
function buildVerifier(conditions) {
    return (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, rsiArr, i) => {
        const result = {};
        for (const c of conditions) {
            if (!c.enabled) continue;
            try {
                switch (c.id) {
                    case 'bull': {
                        result.bull = m20[i] && m60[i] && m120[i] &&
                            d[i].close > m20[i] && m20[i] > m60[i] && m60[i] > m120[i];
                        break;
                    }
                    case 'prev_gain': {
                        const val = c.value != null ? c.value : 1.5;
                        result.prev_gain = +(d[i-1].return * 100).toFixed(2);
                        break;
                    }
                    case 'yang_line': {
                        result.yang_line = d[i].close > d[i].open;
                        break;
                    }
                    case 'volume': {
                        const val = c.value != null ? c.value : 1.5;
                        const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        result.volume_ratio = avgV > 0 ? +(d[i].volume / avgV).toFixed(2) : 0;
                        break;
                    }
                    case 'close_high': {
                        const range = d[i].high - d[i].low;
                        result.close_pos = range > 0 ? +((d[i].close - d[i].low) / range).toFixed(2) : 0;
                        break;
                    }
                    case 'macd': {
                        result.macd_golden = dif[i] > dea[i] && dea[i] > 0;
                        result.dif = +(dif[i] * 1000).toFixed(2);
                        result.dea = +(dea[i] * 1000).toFixed(2);
                        break;
                    }
                    case 'triple_ma': {
                        result.triple_ma = m5[i] && m10[i] && m5[i] > m10[i] && m10[i] > m20[i];
                        break;
                    }
                    case 'rsi': {
                        result.rsi = rsiArr[i] ? +rsiArr[i].toFixed(1) : 0;
                        break;
                    }
                    case 'ret_20': {
                        result.ret_20 = i >= 20 ? +((d[i].close - cl[i-20]) / cl[i-20] * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'body': {
                        result.body = +(Math.abs(d[i].close - d[i].open) / d[i].open * 100).toFixed(2);
                        break;
                    }
                    case 'no_limit_up': {
                        result.is_limit_up = d[i].return > 0.095;
                        break;
                    }
                    case 'rsi_above_50': {
                        result.rsi_above_50 = rsiArr[i] ? +rsiArr[i].toFixed(1) : 0;
                        break;
                    }
                    case 'above_ma20': {
                        result.above_ma20 = m20[i] ? +(d[i].close - m20[i]).toFixed(2) : 0;
                        result.ma20 = m20[i] ? +m20[i].toFixed(2) : 0;
                        break;
                    }
                    case 'above_ma60': {
                        result.above_ma60 = m60[i] ? +(d[i].close - m60[i]).toFixed(2) : 0;
                        result.ma60 = m60[i] ? +m60[i].toFixed(2) : 0;
                        break;
                    }
                    case 'ret5_pos': {
                        result.ret5_pos = i >= 5 ? +((d[i].close - cl[i-5]) / cl[i-5] * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'ret10_pos': {
                        result.ret10_pos = i >= 10 ? +((d[i].close - cl[i-10]) / cl[i-10] * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'ret20_pos': {
                        result.ret20_pos = i >= 20 ? +((d[i].close - cl[i-20]) / cl[i-20] * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'ret5_range': {
                        result.ret5 = i >= 5 ? +((d[i].close - cl[i-5]) / cl[i-5] * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'ret10_range': {
                        result.ret10 = i >= 10 ? +((d[i].close - cl[i-10]) / cl[i-10] * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'prev_day_positive': {
                        result.prev_day_positive = i > 0 ? +(d[i-1].return * 100).toFixed(2) : 0;
                        break;
                    }
                    case 'gap_up_2pct': {
                        const gapThr = c.value != null ? c.value : 2;
                        const gapVal = i > 0 ? +((d[i].open - d[i-1].close) / d[i-1].close * 100).toFixed(2) : 0;
                        result.gap_up = gapVal;
                        result.gap_threshold = gapThr;
                        break;
                    }
                    case 'volume_shrink': {
                        const vr = c.value != null ? c.value : 0.5;
                        const avgV5 = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        const volRatio = avgV5 > 0 ? +(d[i].volume / avgV5).toFixed(3) : 0;
                        result.volume_ratio = volRatio;
                        result.volume_threshold = vr;
                        break;
                    }
                    case 'doji': {
                        const dt = c.value != null ? c.value : 0.5;
                        const bodyPct = +(Math.abs(d[i].close - d[i].open) / d[i].open * 100).toFixed(2);
                        result.doji_body = bodyPct;
                        result.doji_threshold = dt;
                        break;
                    }
                    case 'zf_range': {
                        const zf = i > 0 ? +((d[i].close - d[i-1].close) / d[i-1].close * 100).toFixed(2) : 0;
                        result.zf_today = zf;
                        break;
                    }
                    case 'close_below': {
                        const mx = c.value != null ? c.value : 8.5;
                        const zf = i > 0 ? +((d[i].close - d[i-1].close) / d[i-1].close * 100).toFixed(2) : 0;
                        result.close_zf = zf;
                        result.close_below_threshold = mx;
                        break;
                    }
                    case 'upper_shadow': {
                        const thr = c.value != null ? c.value : 1.5;
                        const shadow = +((d[i].high - d[i].close) / d[i].close * 100).toFixed(2);
                        result.upper_shadow = shadow;
                        result.shadow_threshold = thr;
                        break;
                    }
                    case 'vol_ratio_max': {
                        const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        result.vol_ratio_max = avgV > 0 ? +(d[i].volume / avgV).toFixed(2) : 0;
                        result.vol_ratio_max_threshold = c.value != null ? c.value : 3.5;
                        break;
                    }
                    case 'vol_ratio_range': {
                        const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                        result.vol_ratio = avgV > 0 ? +(d[i].volume / avgV).toFixed(2) : 0;
                        result.vol_ratio_min = c.min != null ? c.min : 1.3;
                        result.vol_ratio_max_val = c.max != null ? c.max : 3.5;
                        break;
                    }
                    case 'gap_range': {
                        const gapVal = i > 0 ? +((d[i].low - d[i-1].high) / d[i-1].high * 100).toFixed(2) : 0;
                        result.gap_pct = gapVal;
                        result.gap_min = c.min != null ? c.min : 0.3;
                        result.gap_max = c.max != null ? c.max : 2.5;
                        break;
                    }
                    case 'zt_gene': {
                        const lookback = c.value != null ? c.value : 3;
                        let found = false;
                        for (let k = Math.max(0, i - lookback + 1); k <= i; k++) {
                            if (d[k].return >= 0.095) { found = true; break; }
                        }
                        result.zt_gene = found;
                        result.zt_gene_days = lookback;
                        break;
                    }
                    case 'amount_ok': {
                        if (i >= 20) {
                            let totalAmount = 0;
                            for (let k = i - 19; k <= i; k++) {
                                totalAmount += d[k].close * d[k].volume;
                            }
                            result.avg_amount_yi = +((totalAmount / 20) / 1e8).toFixed(2);
                            result.amount_threshold = c.value != null ? c.value : 1.5;
                        }
                        break;
                    }
                    case 'ret_20_range': {
                        const ret20 = i >= 20 ? +((d[i].close - cl[i-20]) / cl[i-20] * 100).toFixed(2) : 0;
                        result.ret_20 = ret20;
                        result.ret_20_min = c.min != null ? c.min : 0;
                        result.ret_20_max = c.max != null ? c.max : 25;
                        break;
                    }
                }
            } catch(e) {}
        }
        return result;
    };
}

function buildRanker(rankMethod) {
    return (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, rsiArr, i) => {
        try {
            switch (rankMethod) {
                case 'daily_gain': return (d[i].close - d[i].open) / d[i].open;
                case 'prev_gain': return d[i-1].return;
                case 'volume_ratio': {
                    const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                    return avgV > 0 ? d[i].volume / avgV : 0;
                }
                case 'close_pos': {
                    const range = d[i].high - d[i].low;
                    return range > 0 ? (d[i].close - d[i].low) / range : 1;
                }
                case 'ret_5': return i >= 5 ? (d[i].close - cl[i-5]) / cl[i-5] : 0;
                case 'ret_10': return i >= 10 ? (d[i].close - cl[i-10]) / cl[i-10] : 0;
                case 'ret_20': return i >= 20 ? (d[i].close - cl[i-20]) / cl[i-20] : 0;
                case 'rsi': {
                    let g = 0, l = 0;
                    for (let j = Math.max(1,i-13); j <= i; j++) {
                        const r = (cl[j] - cl[j-1]) / cl[j-1];
                        if (r > 0) g += r; else l -= r;
                    }
                    return l === 0 ? 100 : 100 - 100/(1 + g/l);
                }
                case 'dif': {
                    const ema12 = calcEMA(cl.slice(Math.max(0,i-50), i+1), 12);
                    const ema26 = calcEMA(cl.slice(Math.max(0,i-50), i+1), 26);
                    const offset = Math.max(0, i-50);
                    return (ema12[ema12.length-1] || 0) - (ema26[ema26.length-1] || 0);
                }
                case 'combo_momentum': {
                    const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                    let g = 0, l = 0;
                    for (let j = Math.max(1,i-13); j <= i; j++) {
                        const r = (cl[j] - cl[j-1]) / cl[j-1];
                        if (r > 0) g += r; else l -= r;
                    }
                    const rsi = l === 0 ? 100 : 100 - 100/(1 + g/l);
                    const ret5 = i >= 5 ? (d[i].close - cl[i-5]) / cl[i-5] : 0;
                    const volR = avgV > 0 ? d[i].volume / avgV : 0;
                    return ret5 * 50 + volR + (rsi - 50);
                }
                default: return d[i].return;
            }
        } catch(e) { return 0; }
    };
}

// 主回测函数
function runBacktest(conditions, rankMethod, maxPerDay, nStocks, holdDays, stopLoss, takeProfit) {
    const ns = nStocks || 100;
    const mpd = maxPerDay || 2;
    const hd = holdDays || 1;
    const sl = stopLoss != null ? stopLoss : -1;
    const tp = takeProfit != null ? takeProfit : -1;
    const hasStop = sl >= 0;
    const hasTP = tp >= 0;

    // 使用真实A股数据
    const stocks = [];
    const stockNames = {};
    const useReal = REAL_STOCKS.length > 0;

    const stockList = useReal ? REAL_STOCKS.slice(0, ns) : [];
    if (useReal) {
        console.log(`Backtest: using ${stockList.length} real A-share stocks`);
    }

    for (let s = 0; s < (useReal ? stockList.length : ns); s++) {
        let data, code, name;

        if (useReal) {
            const rs = stockList[s];
            code = rs.code;
            name = rs.name;
            // 转换真实数据格式为回测引擎格式
            data = rs.bars.map(b => ({
                date: b.date,
                open: b.open,
                close: b.close,
                high: b.high,
                low: b.low,
                volume: b.volume,
                overnightReturn: b.overnightReturn,
                return: b.pctChange / 100,  // 转为小数
            }));
        } else {
            // 模拟数据（回退）
            data = generateStock(1000 + s * 7919, 2005, 2025);
            code = `S${String(s+1).padStart(4,'0')}`;
            name = `模拟股票${s+1}`;
        }

        const cl = data.map(x => x.close);
        const vl = data.map(x => x.volume);
        const ema12 = calcEMA(cl, 12);
        const ema26 = calcEMA(cl, 26);
        const difArr = ema12.map((v,i) => v - ema26[i]);
        const deaArr = calcEMA(difArr, 9);
        const rsiArr = [];
        for (let i = 0; i < data.length; i++) rsiArr.push(calcRSI(cl, i));

        const sym = code + "." + name;
        stockNames[sym] = name;
        stocks.push({ data, cl, vl, difArr, deaArr, rsiArr, sym });
    }

    // MA预计算（按需）
    function getMA(stock, period, idx) {
        return calcMA(stock.cl, idx, period);
    }

    const filterFn = buildFilter(conditions);
    const verifyFn = buildVerifier(conditions);
    const rankFn = buildRanker(rankMethod);

    // 扫描所有股票
    const dayData = {};
    const stockMap = {};

    for (let s = 0; s < stocks.length; s++) {
        const stock = stocks[s];
        const sym = stock.sym;
        stockMap[sym] = stock;

        const { data, cl, vl, difArr, deaArr, rsiArr } = stock;
        const len = data.length;

        // 预计算MA
        const ma5 = [], ma10 = [], ma20 = [], ma60 = [], ma120 = [];
        for (let i = 0; i < len; i++) {
            ma5.push(calcMA(cl, i, 5));
            ma10.push(calcMA(cl, i, 10));
            ma20.push(calcMA(cl, i, 20));
            ma60.push(calcMA(cl, i, 60));
            ma120.push(calcMA(cl, i, 120));
        }

        for (let i = 20; i < len - 1; i++) {
            if (!filterFn(data, cl, vl, ma5, ma10, ma20, ma60, ma120, difArr, deaArr, rsiArr, i)) continue;

            const date = data[i].date;
            if (!dayData[date]) dayData[date] = [];
            dayData[date].push({
                sym, i,
                score: rankFn(data, cl, vl, ma5, ma10, ma20, ma60, ma120, difArr, deaArr, rsiArr, i),
                verify: verifyFn(data, cl, vl, ma5, ma10, ma20, ma60, ma120, difArr, deaArr, rsiArr, i),
            });
        }
    }

    // 每天取前N支
    let wins = 0, losses = 0, totalReturn = 0;
    const tradeReturns = [];
    const yearData = {};
    let totalSignals = 0, daysWithSignals = 0, maxPool = 0;
    const signalCounts = [];

    const dates = Object.keys(dayData).sort();
    for (const date of dates) {
        const signals = dayData[date];
        totalSignals += signals.length;
        if (signals.length > maxPool) maxPool = signals.length;
        if (signals.length > 0) daysWithSignals++;
        signalCounts.push(signals.length);

        signals.sort((a, b) => b.score - a.score);
        const selected = signals.slice(0, mpd);

        for (const sig of selected) {
            const sdata = stockMap[sig.sym].data;
            if (sig.i + 1 >= sdata.length) continue;

            const buyPrice = sdata[sig.i].close;
            const stopPrice = hasStop ? buyPrice * (1 - sl / 100) : -1;
            const takePrice = hasTP ? buyPrice * (1 + tp / 100) : -1;

            let sellPrice, exitReason = '到期';
            let sold = false;

            if (hd === 1) {
                // T+1: 次日开盘卖出（原逻辑）
                sellPrice = sdata[sig.i + 1].open;
            } else {
                // 多日持仓：逐日检查止损/止盈
                for (let h = 1; h <= hd; h++) {
                    if (sig.i + h >= sdata.length) break;
                    const bar = sdata[sig.i + h];

                    if (hasStop && bar.close <= stopPrice) {
                        sellPrice = Math.min(bar.open, bar.close); // 按当日较低价卖出
                        exitReason = '止损';
                        sold = true;
                        break;
                    }
                    if (hasTP && bar.close >= takePrice) {
                        sellPrice = Math.max(bar.open, bar.close); // 按当日较高价卖出
                        exitReason = '止盈';
                        sold = true;
                        break;
                    }
                    // 最后一天以收盘价卖出
                    if (h === hd) {
                        sellPrice = bar.close;
                    }
                }
                if (!sold && !sellPrice) {
                    sellPrice = sdata[Math.min(sig.i + hd, sdata.length - 1)].close;
                }
            }

            if (sellPrice == null) sellPrice = sdata[sig.i + 1].close;

            const rawRet = (sellPrice - buyPrice) / buyPrice;
            const cost = 0.0011;  // 佣金万3*2 + 印花税万5
            const net = rawRet - cost;
            totalReturn += net;
            if (net > 0) wins++; else losses++;

            const year = date.split("-")[0];
            if (!yearData[year]) yearData[year] = [];
            yearData[year].push({
                date, symbol: sig.sym, name: stockNames[sig.sym],
                buyPrice: +buyPrice.toFixed(2),
                sellPrice: +sellPrice.toFixed(2),
                rawRet: +rawRet.toFixed(6),
                cost: cost,
                ret: +net.toFixed(6),
                exitReason,
                holdDays: hd,
                verify: sig.verify,
            });

            tradeReturns.push({
                date, symbol: sig.sym, name: stockNames[sig.sym],
                buyPrice: +buyPrice.toFixed(2),
                sellPrice: +sellPrice.toFixed(2),
                rawRet: +rawRet.toFixed(6),
                cost: cost,
                ret: +net.toFixed(6),
                exitReason,
                holdDays: hd,
                verify: sig.verify,
            });
        }
    }

    const n = wins + losses;
    const avg = n > 0 ? totalReturn / n : 0;
    const winRate = n > 0 ? wins / n : 0;
    const ann = n > 0 ? Math.pow(1 + avg, 252) - 1 : 0;
    const cum = n > 0 ? Math.pow(1 + avg, n) - 1 : 0;
    const variance = n > 0 ? tradeReturns.reduce((s, r) => s + (r.ret - avg) ** 2, 0) / n : 0;
    const sharpe = variance > 0 ? (avg / Math.sqrt(variance)) * Math.sqrt(252) : 0;
    const avgWin = wins > 0 ? tradeReturns.filter(r => r.ret > 0).reduce((s, r) => s + r.ret, 0) / wins : 0;
    const avgLoss = losses > 0 ? Math.abs(tradeReturns.filter(r => r.ret < 0).reduce((s, r) => s + r.ret, 0) / losses) : 0;
    const pf = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? Infinity : 0);
    const avgPool = signalCounts.length > 0 ? signalCounts.reduce((a, b) => a + b, 0) / signalCounts.length : 0;

    // 按年度
    const yearResults = Object.entries(yearData).map(([y, trds]) => {
        const rets = trds.map(t => t.ret);
        const w = rets.filter(r => r > 0).length;
        const nn = rets.length;
        const a = rets.reduce((x, b) => x + b, 0) / nn;
        return { year: y, n: nn, winRate: w / nn, avg: a, cum: Math.pow(1 + a, nn) - 1, trades: trds };
    }).sort((a, b) => b.cum - a.cum);

    // 收益曲线
    let equityCurve = [];
    let equity = 1;
    const step = Math.max(1, Math.floor(tradeReturns.length / 50));
    for (let i = 0; i < tradeReturns.length; i++) {
        equity *= (1 + tradeReturns[i].ret);
        if (i % step === 0 || i === tradeReturns.length - 1) {
            equityCurve.push({ idx: i, equity: equity - 1 });
        }
    }

    return {
        n, wins, losses, winRate, avg, ann, cum, sharpe,
        pf: pf === Infinity ? 9999 : pf,
        avgWin, avgLoss,
        totalSignals, daysWithSignals, avgPool, maxPool,
        yearResults, equityCurve, cost: 0.0011,
    };
}

// ==================== API 路由 ====================

app.post('/api/backtest', async (req, res) => {
    try {
        const { conditions, rankMethod, maxPerDay, nStocks, holdDays, stopLoss, takeProfit } = req.body;
        if (!conditions || !Array.isArray(conditions)) {
            return res.status(400).json({ error: 'conditions is required and must be an array' });
        }
        const result = runBacktest(conditions, rankMethod || 'ret_10', maxPerDay || 2, nStocks || 100, holdDays, stopLoss, takeProfit);
        res.json(result);
    } catch (err) {
        console.error('Backtest error:', err);
        res.status(500).json({ error: err.message, stack: err.stack });
    }
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Backtest server running at http://localhost:${PORT}`);
    console.log(`Open http://localhost:${PORT} in your browser`);
});
