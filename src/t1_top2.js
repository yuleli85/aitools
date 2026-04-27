#!/usr/bin/env node
/**
 * A股 T+1 每日精选2支 - Top N排序法
 * 逻辑: 用宽松条件筛选候选池，按相对强度排序，每天只取前2
 * node src/t1_top2.js
 */

function randn() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const REGIMES = [
    ["2005-06-01", "2007-10-31", "super_bull",     "超级牛市"],
    ["2007-11-01", "2008-10-31", "crash",          "金融危机"],
    ["2008-11-01", "2009-07-31", "rebound",        "四万亿反弹"],
    ["2010-01-01", "2013-06-30", "bear",           "漫长熊市"],
    ["2014-06-01", "2015-06-12", "leveraged_bull", "杠杆牛市"],
    ["2015-06-13", "2016-01-31", "stock_crash",    "股灾"],
    ["2016-02-01", "2017-12-31", "value",          "价值投资"],
    ["2018-01-01", "2018-12-31", "trade_war",      "贸易战"],
    ["2019-01-01", "2021-02-18", "core_bull",      "核心资产牛"],
    ["2021-02-19", "2024-01-31", "correction",     "调整下跌"],
    ["2024-02-01", "2024-09-23", "sideways",       "震荡市"],
    ["2024-09-24", "2024-10-08", "policy_bull",    "政策牛"],
];

function getMarketState(dateStr) {
    const m = {
        super_bull:     { drift: 0.010, vol: 0.020, overnightPct: 0.35 },
        crash:          { drift: -0.008, vol: 0.030, overnightPct: 0.30 },
        rebound:        { drift: 0.006, vol: 0.018, overnightPct: 0.35 },
        bear:           { drift: -0.001, vol: 0.015, overnightPct: 0.30 },
        leveraged_bull: { drift: 0.005, vol: 0.022, overnightPct: 0.40 },
        stock_crash:    { drift: -0.006, vol: 0.035, overnightPct: 0.30 },
        value:          { drift: 0.0005, vol: 0.010, overnightPct: 0.25 },
        trade_war:      { drift: -0.001, vol: 0.018, overnightPct: 0.30 },
        core_bull:      { drift: 0.0015, vol: 0.015, overnightPct: 0.30 },
        correction:     { drift: -0.001, vol: 0.015, overnightPct: 0.30 },
        sideways:       { drift: 0.0,   vol: 0.012, overnightPct: 0.25 },
        policy_bull:    { drift: 0.015, vol: 0.025, overnightPct: 0.40 },
    };
    for (const [s, e, r] of REGIMES) {
        if (dateStr >= s && dateStr <= e) return m[r] || m.normal;
    }
    return { drift: 0.0003, vol: 0.015, overnightPct: 0.30 };
}

function isInBull(dateStr) {
    const bull = [
        ["2005-06-01","2007-10-31"],["2008-11-01","2009-07-31"],
        ["2014-06-01","2015-06-12"],["2019-01-01","2021-02-18"]
    ];
    return bull.some(([s,e]) => dateStr >= s && dateStr <= e);
}

function generateUniverse(nStocks, startYear, endYear) {
    const universe = [];
    for (let s = 0; s < nStocks; s++) {
        const seed = 1000 + s * 7919;
        let seedVal = seed;
        function rng() {
            seedVal = (seedVal * 16807 + 12345) % 2147483647;
            return ((seedVal % 10000) + 1) / 10001;
        }
        function rngN() {
            let u = rng(), v = rng();
            while (u === 0) u = rng();
            return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
        }

        const data = [];
        const startDate = new Date(startYear, 0, 1);
        const endDate = new Date(endYear, 11, 31);
        let currentDate = new Date(startDate);
        let price = 8 + rng() * 40;

        const isTheme = rng() < 0.3;
        const beta = 0.7 + rng() * 0.8;

        let trendState = 0;
        let trendDur = 0;
        let trendTarget = 20 + Math.floor(rng() * 80);
        let recentRets = [];

        while (currentDate <= endDate) {
            const dow = currentDate.getDay();
            if (dow !== 0 && dow !== 6) {
                const dateStr = currentDate.toISOString().split("T")[0];
                const st = getMarketState(dateStr);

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

                let td = 0;
                switch (trendState) {
                    case 0: td = 0; break;
                    case 1: td = st.drift * 1.5 + 0.003; break;
                    case 2: td = st.drift * 2 + 0.006; break;
                    case 3: td = -0.002; break;
                    case 4: td = st.drift * 1.5 - 0.003; break;
                }

                if (recentRets.length >= 5) {
                    const r5 = recentRets.slice(-5).reduce((a,b)=>a+b,0);
                    if (r5 > 0.15) td -= 0.005;
                    if (r5 < -0.12) td += 0.004;
                }
                td *= beta;

                let overnightRet = td * st.overnightPct + st.vol * 0.5 * beta * rngN();
                let intradayRet = td * (1 - st.overnightPct) + st.vol * 0.5 * beta * rngN();

                const ztProb = st.ztProb * (trendState >= 1 ? 3 : 1) * (isTheme ? 4 : 1);
                const isZT = rng() < ztProb && trendState >= 1;

                if (isZT) {
                    const gapPct = rng() < 0.3 ? 0.098 : (0.005 + rng() * 0.04);
                    const openPrice = price * (1 + gapPct);
                    overnightRet = gapPct;
                    const closePrice = price * 1.098;
                    intradayRet = (closePrice - openPrice) / openPrice;

                    data.push({
                        date: dateStr, open: +openPrice.toFixed(2),
                        high: closePrice, low: openPrice, close: +closePrice.toFixed(2),
                        return: 0.098, overnightReturn: +overnightRet.toFixed(6),
                        volume: Math.floor(5e7 * (2 + rng() * 4)),
                        dayOfWeek: dow, bull: isInBull(dateStr),
                    });
                    price = closePrice;
                    recentRets.push(0.098);
                } else {
                    const openPrice = price * (1 + overnightRet);
                    const closePrice = openPrice * (1 + intradayRet);
                    const fullRet = (closePrice - price) / price;
                    const absR = Math.abs(fullRet);
                    const volM = absR > 0.05 ? 3 + rng()*3 : absR > 0.03 ? 2 + rng()*2 :
                                 absR > 0.01 ? 1.2 + rng()*1.5 : 0.5 + rng()*1.5;

                    data.push({
                        date: dateStr, open: +openPrice.toFixed(2),
                        high: +(Math.max(openPrice, closePrice) * (1 + Math.abs(rngN())*0.005)).toFixed(2),
                        low: +(Math.min(openPrice, closePrice) * (1 - Math.abs(rngN())*0.005)).toFixed(2),
                        close: +closePrice.toFixed(2),
                        return: +fullRet.toFixed(6),
                        overnightReturn: +overnightRet.toFixed(6),
                        volume: Math.floor(5e7 * volM),
                        dayOfWeek: dow, bull: isInBull(dateStr),
                    });
                    price = closePrice;
                    recentRets.push(fullRet);
                }
                if (recentRets.length > 20) recentRets.shift();
            }
            currentDate.setDate(currentDate.getDate() + 1);
        }
        universe.push({ symbol: `S${String(s+1).padStart(4,'0')}`, data });
    }
    return universe;
}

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

function fmt(n) { return (n>=0?"+":"") + (n*100).toFixed(2) + "%"; }

// ========== Top N 排序法 ==========
function topNStrategy(universe, maxPerDay, filterFn, scoreFn) {
    // 按日期分组
    const dayData = {};
    const stockMap = {};

    for (const stock of universe) {
        stockMap[stock.symbol] = stock.data;
        const d = stock.data;
        const closes = d.map(x => x.close);
        const vols = d.map(x => x.volume);

        const ma5=[], ma10=[], ma20=[], ma60=[], ma120=[];
        const ema12a = calcEMA(closes, 12);
        const ema26a = calcEMA(closes, 26);
        const dif = ema12a.map((v,i) => v - ema26a[i]);
        const dea = calcEMA(dif, 9);

        for (let i = 0; i < d.length; i++) {
            ma5.push(calcMA(closes, i, 5));
            ma10.push(calcMA(closes, i, 10));
            ma20.push(calcMA(closes, i, 20));
            ma60.push(calcMA(closes, i, 60));
            ma120.push(calcMA(closes, i, 120));
        }

        for (let i = 20; i < d.length - 1; i++) {
            const row = d[i];
            if (!filterFn(d, closes, vols, ma5, ma10, ma20, ma60, ma120, dif, dea, i)) continue;

            const date = row.date;
            if (!dayData[date]) dayData[date] = [];
            dayData[date].push({
                symbol: stock.symbol, idx: i, data: row,
                score: scoreFn(d, closes, vols, ma5, ma10, ma20, ma60, ma120, dif, dea, i),
            });
        }
    }

    // 每天排序，取前N
    let wins = 0, losses = 0, totalReturn = 0;
    const tradeReturns = [];
    let totalDays = 0, daysWithSignals = 0;
    let scoreDistribution = [];

    for (const [date, signals] of Object.entries(dayData)) {
        totalDays++;
        if (signals.length === 0) continue;
        daysWithSignals++;

        // 按得分排序（高到低）
        signals.sort((a, b) => b.score - a.score);
        scoreDistribution.push(signals.length);

        const selected = signals.slice(0, maxPerDay);
        for (const sig of selected) {
            const sdata = stockMap[sig.symbol];
            const nextIdx = sig.idx + 1;
            if (nextIdx >= sdata.length) continue;

            const overnightRet = sdata[nextIdx].overnightReturn;
            const cost = 0.0011;
            const net = overnightRet - cost;
            totalReturn += net;
            if (net > 0) wins++; else losses++;
            tradeReturns.push({ date, symbol: sig.symbol, ret: net, score: sig.score });
        }
    }

    const n = wins + losses;
    const avg = n > 0 ? totalReturn / n : 0;
    const wr = n > 0 ? wins / n : 0;
    const ann = n > 0 ? Math.pow(1+avg, 252) - 1 : 0;
    const cum = n > 0 ? Math.pow(1+avg, n) - 1 : 0;
    const variance = n > 0 ? tradeReturns.reduce((s,r) => s + (r.ret-avg)**2, 0) / n : 0;
    const sharpe = variance > 0 ? (avg / Math.sqrt(variance)) * Math.sqrt(252) : 0;
    const avgWin = wins > 0 ? tradeReturns.filter(r=>r.ret>0).reduce((s,r)=>s+r.ret,0)/wins : 0;
    const avgLoss = losses > 0 ? Math.abs(tradeReturns.filter(r=>r.ret<0).reduce((s,r)=>s+r.ret,0)/losses) : 0;
    const pf = avgLoss > 0 ? avgWin/avgLoss : (avgWin>0 ? Infinity : 0);

    const avgPool = scoreDistribution.length > 0 ? scoreDistribution.reduce((a,b)=>a+b,0)/scoreDistribution.length : 0;
    const maxPool = scoreDistribution.length > 0 ? Math.max(...scoreDistribution) : 0;

    // 按得分区间统计胜率
    let scoreRanges = [];
    if (tradeReturns.length > 0) {
        const minS = Math.min(...tradeReturns.map(r=>r.score));
        const maxS = Math.max(...tradeReturns.map(r=>r.score));
        const range = maxS - minS;
        const bins = 5;
        for (let b = 0; b < bins; b++) {
            const lo = minS + (range/bins)*b;
            const hi = minS + (range/bins)*(b+1);
            const binTrades = tradeReturns.filter(r => r.score >= lo && (b===bins-1 ? r.score <= hi : r.score < hi));
            if (binTrades.length > 0) {
                const bw = binTrades.filter(r=>r.ret>0).length;
                scoreRanges.push({ lo, hi, n: binTrades.length, wr: bw/binTrades.length });
            }
        }
    }

    return {
        n, wins, losses, winRate: wr, avg, ann, cum, sharpe, pf, avgWin, avgLoss,
        tradeReturns, totalDays, daysWithSignals, avgPool, maxPool, scoreRanges,
    };
}

// ========== 主程序 ==========
function main() {
    const N_STOCKS = 100;
    console.log("=".repeat(100));
    console.log(`          A股 T+1 每日精选2支 - Top N排序法`);
    console.log("=".repeat(100));
    console.log(`模拟 ${N_STOCKS} 只股票 (2005-2024)`);
    console.log(`策略: 宽松条件筛选候选池 → 按得分排序 → 每天取前2支\n`);

    const universe = generateUniverse(N_STOCKS, 2005, 2024);
    console.log(`生成完成，平均每只 ${universe[0].data.length} 个交易日\n`);

    // ========== 基础过滤函数 ==========
    // 所有策略都用同一个基础过滤
    function baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) {
        if (!d[i].bull) return false;
        if (!m20[i] || !m60[i] || !m120[i]) return false;
        if (d[i].close <= m20[i] || m20[i] <= m60[i] || m60[i] <= m120[i]) return false;
        return true;
    }

    // ========== 策略定义 ==========
    const strategies = [];

    // S1: 基础 + 涨>1%，按当日涨幅排序
    strategies.push({
        name: "S1: 牛势+涨>1%，按当日涨幅排序",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) =>
            baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) &&
            d[i-1].return > 0.01 && d[i].return > 0,
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => d[i].return,
    });

    // S2: 基础 + 涨>1% + 阳线 + 放量，按放量倍数排序
    strategies.push({
        name: "S2: 牛势+涨>1%+阳线+放量，按放量倍数",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i-1].return <= 0.01) return false;
            if (d[i].close <= d[i].open) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].volume >= avgV * 1.2;
        },
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].volume / avgV;
        },
    });

    // S3: 基础 + 涨>1% + 阳线 + 放量 + 收高位，按综合得分
    strategies.push({
        name: "S3: 牛势+涨>1%+阳线+放量+收高位",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i-1].return <= 0.01) return false;
            if (d[i].close <= d[i].open) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            if (d[i].volume < avgV * 1.2) return false;
            const range = d[i].high - d[i].low;
            return range > 0 ? (d[i].close - d[i].low) / range > 0.65 : true;
        },
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            const volRatio = d[i].volume / avgV;
            const range = d[i].high - d[i].low;
            const closePos = range > 0 ? (d[i].close - d[i].low) / range : 1;
            // 综合得分: 当日涨幅 + 放量倍数 + 收盘位置
            return d[i].return * 100 + volRatio + closePos * 2;
        },
    });

    // S4: 基础 + 涨>1.5% + 阳线 + 放量1.5倍 + 收高位 + MACD金叉
    strategies.push({
        name: "S4: 牛势+涨>1.5%+阳线+放量1.5x+收高位+MACD",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i-1].return <= 0.015) return false;
            if (d[i].close <= d[i].open) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            if (d[i].volume < avgV * 1.5) return false;
            const range = d[i].high - d[i].low;
            if (range > 0 && (d[i].close - d[i].low) / range <= 0.65) return false;
            return dif[i] > dea[i] && dea[i] > 0;
        },
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].return * 100 + d[i].volume / avgV;
        },
    });

    // S5: S3 基础上加 RSI 50-70
    strategies.push({
        name: "S5: 牛势+涨>1%+阳线+放量+收高位+RSI50-70",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i-1].return <= 0.01) return false;
            if (d[i].close <= d[i].open) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            if (d[i].volume < avgV * 1.2) return false;
            const range = d[i].high - d[i].low;
            if (range > 0 && (d[i].close - d[i].low) / range <= 0.65) return false;
            const rsi = calcRSI(cl, i);
            return rsi && rsi > 50 && rsi < 70;
        },
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].return * 100 + d[i].volume / avgV;
        },
    });

    // S6: 涨>2% + 阳线 + 放量2倍 + 收高位 + MACD金叉 + 三顺
    strategies.push({
        name: "S6: 牛势+涨>2%+阳线+放量2x+收高位+MACD+三顺",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i-1].return <= 0.02) return false;
            if (d[i].close <= d[i].open) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            if (d[i].volume < avgV * 2) return false;
            const range = d[i].high - d[i].low;
            if (range > 0 && (d[i].close - d[i].low) / range <= 0.65) return false;
            if (dif[i] <= dea[i] || dea[i] <= 0) return false;
            if (!m5[i] || !m10[i] || m5[i] <= m10[i] || m10[i] <= m20[i]) return false;
            return true;
        },
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].return * 100 + d[i].volume / avgV;
        },
    });

    // S7: S3 基础上加 20日涨幅>5%
    strategies.push({
        name: "S7: S3+20日涨幅>5%趋势确认",
        filter: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i-1].return <= 0.01) return false;
            if (d[i].close <= d[i].open) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            if (d[i].volume < avgV * 1.2) return false;
            const range = d[i].high - d[i].low;
            if (range > 0 && (d[i].close - d[i].low) / range <= 0.65) return false;
            const ret20 = (d[i].close - cl[i-20]) / cl[i-20];
            return ret20 > 0.05;
        },
        score: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].return * 100 + d[i].volume / avgV;
        },
    });

    // ========== 执行回测 ==========
    const results = [];

    console.log("─".repeat(100));
    console.log(`  每日取前2支，回测结果`);
    console.log("─".repeat(100));
    console.log(`  ${"策略".padEnd(38)} | ${"日均候选".padStart(8)} | ${"总交易".padStart(5)} | ${"胜率".padStart(6)} | ${"均收益".padStart(8)} | ${"年化".padStart(9)} | ${"累计".padStart(9)} | ${"盈亏比".padStart(6)}`);
    console.log("  " + "─".repeat(100));

    for (const s of strategies) {
        const r = topNStrategy(universe, 2, s.filter, s.score);
        results.push({ ...r, name: s.name });

        console.log(`  ${s.name.slice(0,36).padEnd(36)} | ${r.avgPool.toFixed(1).padStart(8)} | ${String(r.n).padStart(5)} | ${(r.winRate*100).toFixed(1).padStart(5)}% | ${fmt(r.avg).padStart(8)} | ${fmt(r.ann).padStart(9)} | ${fmt(r.cum).padStart(9)} | ${r.pf===Infinity?"Inf":r.pf.toFixed(2)}`);
    }

    // TOP 5 按累计收益排序
    const valid = results.filter(r => r.n > 0).sort((a,b) => b.cum - a.cum);

    console.log("\n" + "═".repeat(100));
    console.log("  🏆 TOP 5 按20年累计收益");
    console.log("═".repeat(100));

    for (let i = 0; i < Math.min(5, valid.length); i++) {
        const r = valid[i];
        console.log(`\n  #${i+1}: ${r.name}`);
        console.log(`      日均候选 ${r.avgPool.toFixed(1)} 支 | 每天取前2 | 总交易 ${r.n} 笔 | ${r.daysWithSignals} 天有信号`);
        console.log(`      胜率: ${(r.winRate*100).toFixed(1)}% | 均收益: ${fmt(r.avg)} | 盈亏比: ${r.pf===Infinity?"Inf":r.pf.toFixed(2)}`);
        console.log(`      年化: ${fmt(r.ann)} | 20年累计: ${fmt(r.cum)} | 夏普: ${r.sharpe.toFixed(2)}`);

        // 按年度
        const yearTrades = {};
        for (const t of r.tradeReturns) {
            const y = t.date.split("-")[0];
            if (!yearTrades[y]) yearTrades[y] = [];
            yearTrades[y].push(t.ret);
        }
        const profitYears = Object.entries(yearTrades).filter(([y,rets]) => rets.reduce((a,b)=>a+b,0) > 0).length;
        console.log(`      盈利年份: ${profitYears}/${Object.keys(yearTrades).length}年`);

        // 显示得分区间与胜率关系
        if (r.scoreRanges.length > 0) {
            console.log(`      得分区间与胜率:`);
            for (const sr of r.scoreRanges) {
                const flag = sr.wr > 0.6 ? "🔥" : sr.wr > 0.5 ? "✅" : "⚠️";
                console.log(`        ${sr.lo.toFixed(1)}-${sr.hi.toFixed(1)}: ${sr.n}笔, 胜率 ${(sr.wr*100).toFixed(1)}% ${flag}`);
            }
        }
    }

    // 输出最优策略的通达信公式
    if (valid.length > 0) {
        const best = valid[0];
        console.log("\n" + "═".repeat(100));
        console.log(`  📋 最优策略: ${best.name}`);
        console.log(`  通达信选股公式（每日选出候选池后按涨幅排序，取前2）`);
        console.log("═".repeat(100));

        if (best.name.includes("S6")) {
            console.log(`
{ 名称: T1精选2支 - 最强动量 }
{ 用法: 每日收盘前选出以下条件的股票，按涨幅排序取前2 }
{ 操作: 当日收盘买入 → 次日开盘卖出 }

{=== 1. 牛市确认(三重均线多头) ===}
M20:=MA(C,20);
M60:=MA(C,60);
M120:=MA(C,120);
牛势:=C>M20 AND M20>M60 AND M60>M120;

{=== 2. 前日涨幅>2%(动量延续) ===}
前日涨幅:=(REF(C,1)-REF(C,2))/REF(C,2)*100;
涨超2%:=前日涨幅>2;

{=== 3. 三顺(短期均线多头) ===}
M5:=MA(C,5);
M10:=MA(C,10);
三顺:=M5>M10 AND M10>M20;

{=== 4. 当日阳线 ===}
阳线:=C>O;

{=== 5. 放量(>2倍均量) ===}
均量:=(REF(V,1)+REF(V,2)+REF(V,3)+REF(V,4)+REF(V,5))/5;
放量:=V>=均量*2;

{=== 6. 收盘在高位 ===}
振幅:=H-L;
收高位:=IF(振幅>0,(C-L)/振幅>0.65,1);

{=== 7. MACD金叉 ===}
DIF:=EMA(C,12)-EMA(C,26);
DEA:=EMA(DIF,9);
MACD金叉:=DIF>DEA AND DEA>0;

{=== 8. 排除涨停 ===}
非涨停:=(C-REF(C,1))/REF(C,1)*100<9.5;

{=== 最终选股 ===}
XG:牛势 AND 涨超2% AND 三顺 AND 阳线 AND 放量 AND 收高位 AND MACD金叉 AND 非涨停;

{ 选出后按当日涨幅(C-O)/O 降序排列，取前2只 }
`);
        }
    }
}

main();
