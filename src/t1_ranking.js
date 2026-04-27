#!/usr/bin/env node
/**
 * 排序指标对比：每天选出候选后，用什么标准选最强2支？
 * node src/t1_ranking.js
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
        let trendState = 0, trendDur = 0, trendTarget = 20 + Math.floor(rng() * 80);
        let recentRets = [];

        while (currentDate <= endDate) {
            const dow = currentDate.getDay();
            if (dow !== 0 && dow !== 6) {
                const dateStr = currentDate.toISOString().split("T")[0];
                const st = getMarketState(dateStr);
                trendDur++;
                if (trendDur > trendTarget) {
                    const tm = [[0.6,0.3,0,0.1,0],[0.1,0.5,0.2,0.2,0],[0,0.1,0.1,0.8,0],[0.2,0,0,0,0.8],[0.2,0,0,0,0.8]];
                    const row = tm[trendState]; const r = rng(); let c = 0;
                    for (let ns = 0; ns < 5; ns++) { c += row[ns]; if (r < c) { trendState = ns; break; } }
                    trendDur = 0; trendTarget = 20 + Math.floor(rng() * 80);
                }
                let td = [0, st.drift*1.5+0.003, st.drift*2+0.006, -0.002, st.drift*1.5-0.003][trendState];
                if (recentRets.length >= 5) {
                    const r5 = recentRets.slice(-5).reduce((a,b)=>a+b,0);
                    if (r5 > 0.15) td -= 0.005; if (r5 < -0.12) td += 0.004;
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
                    data.push({ date: dateStr, open: +openPrice.toFixed(2), high: closePrice, low: openPrice, close: +closePrice.toFixed(2),
                        return: 0.098, overnightReturn: +overnightRet.toFixed(6), volume: Math.floor(5e7*(2+rng()*4)),
                        dayOfWeek: dow, bull: isInBull(dateStr) });
                    price = closePrice; recentRets.push(0.098);
                } else {
                    const openPrice = price * (1 + overnightRet);
                    const closePrice = openPrice * (1 + intradayRet);
                    const fullRet = (closePrice - price) / price;
                    const absR = Math.abs(fullRet);
                    const volM = absR > 0.05 ? 3+rng()*3 : absR > 0.03 ? 2+rng()*2 : absR > 0.01 ? 1.2+rng()*1.5 : 0.5+rng()*1.5;
                    data.push({ date: dateStr, open: +openPrice.toFixed(2),
                        high: +(Math.max(openPrice,closePrice)*(1+Math.abs(rngN())*0.005)).toFixed(2),
                        low: +(Math.min(openPrice,closePrice)*(1-Math.abs(rngN())*0.005)).toFixed(2),
                        close: +closePrice.toFixed(2), return: +fullRet.toFixed(6),
                        overnightReturn: +overnightRet.toFixed(6), volume: Math.floor(5e7*volM),
                        dayOfWeek: dow, bull: isInBull(dateStr) });
                    price = closePrice; recentRets.push(fullRet);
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
    let s = 0; for (let j = idx-period+1; j <= idx; j++) s += closes[j]; return s / period;
}

function calcEMA(arr, period) {
    const k = 2/(period+1); const r = [arr[0]];
    for (let i = 1; i < arr.length; i++) r.push(arr[i]*k + r[i-1]*(1-k));
    return r;
}

function fmt(n) { return (n>=0?"+":"") + (n*100).toFixed(2) + "%"; }

// ========== 统一基础过滤 ==========
function baseFilter(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) {
    if (!d[i].bull) return false;
    if (!m20[i] || !m60[i] || !m120[i]) return false;
    if (d[i].close <= m20[i] || m20[i] <= m60[i] || m60[i] <= m120[i]) return false;
    if (d[i-1].return <= 0.015) return false;
    if (d[i].close <= d[i].open) return false;
    const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
    if (d[i].volume < avgV * 1.5) return false;
    const range = d[i].high - d[i].low;
    if (range > 0 && (d[i].close - d[i].low) / range <= 0.65) return false;
    if (dif[i] <= dea[i] || dea[i] <= 0) return false;
    if (!m5[i] || !m10[i] || m5[i] <= m10[i] || m10[i] <= m20[i]) return false;
    return true;
}

// ========== 候选池扫描 + 不同排序方法 ==========
function runRankingTest(universe, maxPerDay, rankFn, rankName) {
    const dayData = {};
    const stockMap = {};

    for (const stock of universe) {
        stockMap[stock.symbol] = stock.data;
        const d = stock.data;
        const cl = d.map(x => x.close);
        const vl = d.map(x => x.volume);
        const ma5=[], ma10=[], ma20=[], ma60=[], ma120=[];
        const ema12a = calcEMA(cl, 12), ema26a = calcEMA(cl, 26);
        const dif = ema12a.map((v,i) => v - ema26a[i]);
        const dea = calcEMA(dif, 9);
        for (let i = 0; i < d.length; i++) {
            ma5.push(calcMA(cl, i, 5)); ma10.push(calcMA(cl, i, 10));
            ma20.push(calcMA(cl, i, 20)); ma60.push(calcMA(cl, i, 60));
            ma120.push(calcMA(cl, i, 120));
        }

        for (let i = 20; i < d.length - 1; i++) {
            if (!baseFilter(d, cl, vl, ma5, ma10, ma20, ma60, ma120, dif, dea, i)) continue;
            const date = d[i].date;
            if (!dayData[date]) dayData[date] = [];
            dayData[date].push({
                symbol: stock.symbol, idx: i,
                score: rankFn(d, cl, vl, ma5, ma10, ma20, ma60, ma120, dif, dea, i),
            });
        }
    }

    let wins = 0, losses = 0, totalReturn = 0;
    const tradeReturns = [];

    for (const [date, signals] of Object.entries(dayData)) {
        signals.sort((a, b) => b.score - a.score);
        const selected = signals.slice(0, maxPerDay);
        for (const sig of selected) {
            const sdata = stockMap[sig.symbol];
            if (sig.idx + 1 >= sdata.length) continue;
            const net = sdata[sig.idx+1].overnightReturn - 0.0011;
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
    const avgWin = wins > 0 ? tradeReturns.filter(r=>r.ret>0).reduce((s,r)=>s+r.ret,0)/wins : 0;
    const avgLoss = losses > 0 ? Math.abs(tradeReturns.filter(r=>r.ret<0).reduce((s,r)=>s+r.ret,0)/losses) : 0;
    const pf = avgLoss > 0 ? avgWin/avgLoss : (avgWin>0 ? Infinity : 0);

    return { rankName, n, wins, losses, winRate: wr, avg, ann, cum, pf, avgWin, avgLoss };
}

function main() {
    const N_STOCKS = 100;
    console.log("=".repeat(100));
    console.log("          排序指标对比：如何选出最强的2支？");
    console.log("=".repeat(100));
    console.log(`模拟 ${N_STOCKS} 只股票，统一基础过滤条件`);
    console.log(`过滤: 牛势 + 前日涨>1.5% + 阳线 + 放量1.5x + 收高位65% + MACD金叉 + 三顺`);
    console.log(`排序后每天取前2支买入，次日开盘卖出`);
    console.log("对比不同排序指标的效果");

    const universe = generateUniverse(N_STOCKS, 2005, 2024);
    console.log(`\n生成完成\n`);

    // ========== 排序指标池 ==========
    const rankers = [
        {
            name: "方法1: 按当日涨幅 (C-O)/O",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => (d[i].close - d[i].open) / d[i].open,
        },
        {
            name: "方法2: 按前日涨幅",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => d[i-1].return,
        },
        {
            name: "方法3: 按放量倍数 V/MA(V,5)",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
                const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                return d[i].volume / avgV;
            },
        },
        {
            name: "方法4: 按收盘位置 (C-L)/(H-L)",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
                const range = d[i].high - d[i].low;
                return range > 0 ? (d[i].close - d[i].low) / range : 1;
            },
        },
        {
            name: "方法5: 按5日涨幅",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => (d[i].close - cl[i-5]) / cl[i-5],
        },
        {
            name: "方法6: 按10日涨幅",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => (d[i].close - cl[i-10]) / cl[i-10],
        },
        {
            name: "方法7: 综合=当日涨幅+放量+收盘位置",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
                const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                const range = d[i].high - d[i].low;
                const closePos = range > 0 ? (d[i].close - d[i].low) / range : 1;
                return (d[i].close - d[i].open)/d[i].open * 100 + d[i].volume/avgV + closePos * 2;
            },
        },
        {
            name: "方法8: 综合=前日涨幅+当日涨幅+放量",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
                const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                return d[i-1].return * 100 + d[i].return * 50 + d[i].volume / avgV * 2;
            },
        },
        {
            name: "方法9: 综合=近5日涨幅+放量+RSI强度",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
                const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                let g = 0, l = 0;
                for (let j = i-13; j <= i; j++) {
                    const r = (cl[j] - cl[j-1]) / cl[j-1];
                    if (r > 0) g += r; else l -= r;
                }
                const rsi = l === 0 ? 100 : 100 - 100/(1 + g/l);
                return (d[i].close - cl[i-5]) / cl[i-5] * 50 + d[i].volume/avgV + (rsi - 50);
            },
        },
        {
            name: "方法10: 动量强度=涨速×放量×收盘",
            fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
                const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
                const volRatio = d[i].volume / avgV;
                const bodyRatio = (d[i].close - d[i].open) / d[i].open;
                const range = d[i].high - d[i].low;
                const closePos = range > 0 ? (d[i].close - d[i].low) / range : 1;
                return d[i-1].return * volRatio * closePos * 1000 + bodyRatio * 500;
            },
        },
    ];

    console.log("─".repeat(100));
    console.log(`  统一每天取前2支，对比不同排序指标`);
    console.log("─".repeat(100));
    console.log(`  ${"排序方法".padEnd(38)} | ${"总交易".padStart(5)} | ${"胜率".padStart(6)} | ${"均收益".padStart(8)} | ${"年化".padStart(9)} | ${"20年累计".padStart(12)} | ${"盈亏比".padStart(6)}`);
    console.log("  " + "─".repeat(100));

    const results = [];
    for (const rk of rankers) {
        const r = runRankingTest(universe, 2, rk.fn, rk.name);
        results.push(r);
        console.log(`  ${rk.name.slice(0,36).padEnd(36)} | ${String(r.n).padStart(5)} | ${(r.winRate*100).toFixed(1).padStart(5)}% | ${fmt(r.avg).padStart(8)} | ${fmt(r.ann).padStart(9)} | ${fmt(r.cum).padStart(12)} | ${r.pf===Infinity?"Inf":r.pf.toFixed(2)}`);
    }

    // 排名
    results.sort((a, b) => b.cum - a.cum);

    console.log("\n" + "═".repeat(100));
    console.log("  🏆 排序效果排名（按20年累计收益）");
    console.log("═".repeat(100));

    for (let i = 0; i < results.length; i++) {
        const r = results[i];
        const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : "  ";
        console.log(`\n  ${medal} #${i+1}: ${r.rankName}`);
        console.log(`      总交易 ${r.n} 笔 | 胜率 ${(r.winRate*100).toFixed(1)}% | 均收益 ${fmt(r.avg)} | 年化 ${fmt(r.ann)} | 累计 ${fmt(r.cum)}`);
    }
}

main();
