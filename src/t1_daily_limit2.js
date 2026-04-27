#!/usr/bin/env node
/**
 * A股 T+1 精选策略 - 每日限2支以内
 * 测试多层过滤，找到刚好每天≤2支股票的最严条件
 * node src/t1_daily_limit2.js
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

// 生成多只股票数据（模拟全市场5000只中抽样100只，按比例缩放）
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

        // 个股特性
        const isTheme = rng() < 0.3;  // 题材股
        const beta = 0.7 + rng() * 0.8; // 个股弹性

        let trendState = 0;
        let trendDur = 0;
        let trendTarget = 20 + Math.floor(rng() * 80);
        let recentRets = [];

        while (currentDate <= endDate) {
            const dow = currentDate.getDay();
            if (dow !== 0 && dow !== 6) {
                const dateStr = currentDate.toISOString().split("T")[0];
                const st = getMarketState(dateStr);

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

                let td = 0;
                switch (trendState) {
                    case 0: td = 0; break;
                    case 1: td = st.drift * 1.5 + 0.003; break;
                    case 2: td = st.drift * 2 + 0.006; break;
                    case 3: td = -0.002; break;
                    case 4: td = st.drift * 1.5 - 0.003; break;
                }

                // 均值回归
                if (recentRets.length >= 5) {
                    const r5 = recentRets.slice(-5).reduce((a,b)=>a+b,0);
                    if (r5 > 0.15) td -= 0.005;
                    if (r5 < -0.12) td += 0.004;
                }

                td *= beta;  // 个股弹性

                let overnightRet = td * st.overnightPct + st.vol * 0.5 * beta * rngN();
                let intradayRet = td * (1 - st.overnightPct) + st.vol * 0.5 * beta * rngN();

                // 涨停
                const ztBase = isTheme ? 0.02 : 0.005;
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

// ========== 每日选股扫描 ==========
function dailyScanAll(universe, filterFn) {
    // 对每一天，扫描所有股票，返回符合条件的股票列表
    const daySignals = {}; // date -> [symbols]

    for (const stock of universe) {
        const d = stock.data;
        const closes = d.map(x => x.close);
        const vols = d.map(x => x.volume);

        // 预计算指标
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
            if (!daySignals[date]) daySignals[date] = [];
            daySignals[date].push({ symbol: stock.symbol, idx: i, data: row });
        }
    }

    return daySignals;
}

function backtestSignals(daySignals, universe) {
    // 对每天选出的股票，如果是第一支(或前N支)买入，次日卖出
    // 模拟实际：每天最多买前2支
    let wins = 0, losses = 0, totalReturn = 0;
    const tradeReturns = [];

    // 建立symbol到data的映射
    const stockMap = {};
    for (const s of universe) stockMap[s.symbol] = s.data;

    for (const [date, signals] of Object.entries(daySignals)) {
        if (signals.length === 0) continue;
        // 每天最多选2支（按涨幅排序，选最强的2支）
        signals.sort((a, b) => b.return - a.return);
        const selected = signals.slice(0, 2);

        for (const sig of selected) {
            const sdata = stockMap[sig.symbol];
            const nextIdx = sig.idx + 1;
            if (nextIdx >= sdata.length) continue;

            const overnightRet = sdata[nextIdx].overnightReturn;
            const cost = 0.0011;
            const net = overnightRet - cost;
            totalReturn += net;
            if (net > 0) wins++; else losses++;
            tradeReturns.push({ date, symbol: sig.symbol, ret: net });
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

    return { n, wins, losses, winRate: wr, avg, ann, cum, sharpe, pf, avgWin, avgLoss, tradeReturns };
}

function fmt(n) { return (n>=0?"+":"") + (n*100).toFixed(2) + "%"; }

// ========== 主程序 ==========
function main() {
    const N_STOCKS = 100; // 模拟100只，按真实市场5000支等比推算
    console.log("=".repeat(100));
    console.log(`          A股 T+1 每日≤2支精选策略`);
    console.log("=".repeat(100));
    console.log(`模拟 ${N_STOCKS} 只股票 (2005-2024)，按比例推算全市场`);
    console.log("目标: 每天选出≤2支，年化翻倍");

    const universe = generateUniverse(N_STOCKS, 2005, 2024);
    console.log(`生成完成，平均每只 ${universe[0].data.length} 个交易日\n`);

    // ========== 定义多层过滤 ==========
    // 所有过滤都要求: 牛市期（三重均线多头）
    const filters = [];

    // L0: 基础
    filters.push({
        name: "L0: 牛势+涨>1%",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!d[i].bull) return false;
            if (!m20[i] || !m60[i] || !m120[i]) return false;
            if (d[i].close <= m20[i] || m20[i] <= m60[i] || m60[i] <= m120[i]) return false;
            if (d[i-1].return <= 0.01) return false;
            return true;
        }
    });

    // L1: 加三顺
    filters.push({
        name: "L1: L0+三顺(MA5>MA10>MA20)",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[0].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            return m5[i] && m10[i] && m5[i] > m10[i] && m10[i] > m20[i];
        }
    });

    // L2: L1+放量
    filters.push({
        name: "L2: L1+放量(>1.5倍均量)",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[1].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            return d[i].volume >= avgV * 1.5;
        }
    });

    // L3: L2+阳线+收高位
    filters.push({
        name: "L3: L2+阳线+收在65%以上",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[2].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (d[i].close <= d[i].open) return false;
            const range = d[i].high - d[i].low;
            return range > 0 ? (d[i].close - d[i].low) / range > 0.65 : true;
        }
    });

    // L4: L3+MACD金叉+RSI50-70
    filters.push({
        name: "L4: L3+MACD金叉+RSI50-70",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[3].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            if (dif[i] <= dea[i] || dea[i] <= 0) return false;
            const rsi = calcRSI(cl, i);
            return rsi && rsi > 50 && rsi < 70;
        }
    });

    // L5: L4+涨幅提高到>2%
    filters.push({
        name: "L5: L4+涨>2%(替代>1%)",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!d[i].bull) return false;
            if (!m20[i] || !m60[i] || !m120[i]) return false;
            if (d[i].close <= m20[i] || m20[i] <= m60[i] || m60[i] <= m120[i]) return false;
            if (d[i-1].return <= 0.02) return false;
            if (!m5[i] || !m10[i] || m5[i] <= m10[i] || m10[i] <= m20[i]) return false;
            const avgV = (vl[i-5]+vl[i-4]+vl[i-3]+vl[i-2]+vl[i-1]) / 5;
            if (d[i].volume < avgV * 1.5) return false;
            if (d[i].close <= d[i].open) return false;
            const range = d[i].high - d[i].low;
            if (range > 0 && (d[i].close - d[i].low) / range <= 0.65) return false;
            if (dif[i] <= dea[i] || dea[i] <= 0) return false;
            const rsi = calcRSI(cl, i);
            return rsi && rsi > 50 && rsi < 70;
        }
    });

    // L6: L5+10日涨幅<25%(避免追高)
    filters.push({
        name: "L6: L5+10日涨幅<25%(防追高)",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[5].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            const ret10 = (d[i].close - cl[i-10]) / cl[i-10];
            return ret10 < 0.25;
        }
    });

    // L7: L6+20日涨幅>5%(确认趋势)
    filters.push({
        name: "L7: L6+20日涨幅5-25%",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[6].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            const ret20 = (d[i].close - cl[i-20]) / cl[i-20];
            return ret20 > 0.05;
        }
    });

    // L8: L7+非一字涨停
    filters.push({
        name: "L8: L7+实体>2%+非涨停",
        fn: (d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i) => {
            if (!filters[7].fn(d, cl, vl, m5, m10, m20, m60, m120, dif, dea, i)) return false;
            const body = Math.abs(d[i].close - d[i].open) / d[i].open;
            if (body < 0.02) return false;
            if (d[i].return > 0.095) return false; // 排除涨停
            return true;
        }
    });

    // 逐层测试
    console.log("─".repeat(100));
    console.log("  逐层过滤结果");
    console.log("─".repeat(100));
    console.log(`  ${"层级".padEnd(30)} | ${"日均信号".padStart(8)} | ${"总交易".padStart(6)} | ${"胜率".padStart(6)} | ${"均收益".padStart(9)} | ${"年化".padStart(10)} | ${"20年累计".padStart(10)}`);
    console.log("  " + "─".repeat(100));

    for (const f of filters) {
        const daySignals = dailyScanAll(universe, f.fn);
        const allDates = Object.keys(daySignals).sort();

        // 统计日均信号数
        let totalSignals = 0;
        let daysWithSignal = 0;
        for (const [date, sigs] of Object.entries(daySignals)) {
            totalSignals += sigs.length;
            if (sigs.length > 0) daysWithSignal++;
        }

        // 超过2支的天数
        let over2 = 0;
        let maxPerDay = 0;
        for (const sigs of Object.values(daySignals)) {
            if (sigs.length > 2) over2++;
            if (sigs.length > maxPerDay) maxPerDay = sigs.length;
        }

        const avgPerDay = daysWithSignal > 0 ? totalSignals / allDates.length : 0;

        // 回测（每天取前2支）
        const result = backtestSignals(daySignals, universe);

        const label = result.n > 0 ?
            `${avgPerDay.toFixed(1)}` :
            `${avgPerDay.toFixed(1)}`;

        console.log(`  ${f.name.padEnd(28)} | ${label.padStart(8)} | ${String(result.n).padStart(6)} | ${(result.winRate*100).toFixed(1).padStart(5)}% | ${fmt(result.avg).padStart(9)} | ${fmt(result.ann).padStart(10)} | ${fmt(result.cum).padStart(10)}`);

        if (over2 > 0) {
            console.log(`    ⚠️ ${over2}天超过2支信号 (最多${maxPerDay}支)`);
        }
    }

    // 最终：最优层级 + 通达信公式
    console.log("\n" + "═".repeat(100));
    console.log("  ═══ 最终推荐 ═══");
    console.log("═".repeat(100));
}

main();
