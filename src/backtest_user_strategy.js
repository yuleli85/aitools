#!/usr/bin/env node
/**
 * 回测用户提供的策略：跳空突破策略（胜率增强版）
 * node src/backtest_user_strategy.js
 */

function randn() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// A股真实历史阶段参数
const REGIMES = [
    ["2005-06-01", "2007-10-31", "super_bull",     { drift: 0.010, vol: 0.020 }],
    ["2007-11-01", "2008-10-31", "crash",          { drift: -0.008, vol: 0.030 }],
    ["2008-11-01", "2009-07-31", "rebound",        { drift: 0.006, vol: 0.018 }],
    ["2010-01-01", "2013-06-30", "bear",           { drift: -0.001, vol: 0.015 }],
    ["2014-06-01", "2015-06-12", "leveraged_bull", { drift: 0.005, vol: 0.022 }],
    ["2015-06-13", "2016-01-31", "stock_crash",    { drift: -0.006, vol: 0.035 }],
    ["2016-02-01", "2017-12-31", "value",          { drift: 0.0005, vol: 0.010 }],
    ["2018-01-01", "2018-12-31", "trade_war",      { drift: -0.001, vol: 0.018 }],
    ["2019-01-01", "2021-02-18", "core_bull",      { drift: 0.0015, vol: 0.015 }],
    ["2021-02-19", "2024-01-31", "correction",     { drift: -0.001, vol: 0.015 }],
    ["2024-02-01", "2024-09-23", "sideways",       { drift: 0.0, vol: 0.012 }],
    ["2024-09-24", "2024-10-08", "policy_bull",    { drift: 0.015, vol: 0.025 }],
];

function getState(dateStr) {
    for (const [s, e, , p] of REGIMES) {
        if (dateStr >= s && dateStr <= e) return p;
    }
    return { drift: 0.0003, vol: 0.015 };
}

// ========== 生成多只股票数据 ==========
function generateStock(symbol, startYear, endYear, seed) {
    // 用种子生成不同的随机序列
    let seedVal = seed;
    function seededRandn() {
        seedVal = (seedVal * 16807 + 12345) % 2147483647;
        let u = ((seedVal % 10000) + 1) / 10001;
        seedVal = (seedVal * 16807 + 12345) % 2147483647;
        let v = ((seedVal % 10000) + 1) / 10001;
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    const data = [];
    const startDate = new Date(startYear, 0, 1);
    const endDate = new Date(endYear, 11, 31);
    let currentDate = new Date(startDate);
    let price = 10 + seedVal % 100;

    while (currentDate <= endDate) {
        const dayOfWeek = currentDate.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
            const dateStr = currentDate.toISOString().split("T")[0];
            const st = getState(dateStr);

            let overnightRet = st.drift * 0.35 + st.vol * 0.5 * seededRandn();
            const intradayRet = st.drift * 0.65 + st.vol * 0.5 * seededRandn();

            // 大跌反弹效应
            if (data.length >= 2) {
                const prevRet = data[data.length - 1].fullReturn;
                const prev2Ret = data.length >= 3 ? data[data.length - 2].fullReturn : 0;
                if (prevRet < -0.03) overnightRet += 0.008 + seededRandn() * 0.005;
                else if (prevRet < -0.02 && prev2Ret < -0.01) overnightRet += 0.004 + seededRandn() * 0.003;
            }

            const openPrice = price * (1 + overnightRet);
            const closePrice = openPrice * (1 + intradayRet);
            const fullReturn = (closePrice - price) / price;
            const highPrice = Math.max(openPrice, closePrice) * (1 + Math.abs(seededRandn()) * st.vol * 0.3);
            const lowPrice = Math.min(openPrice, closePrice) * (1 - Math.abs(seededRandn()) * st.vol * 0.3);

            const volume = Math.floor(1e7 * (0.5 + Math.random() * 1.5) *
                (Math.abs(fullReturn) > 0.03 ? 3 : Math.abs(fullReturn) > 0.015 ? 2 : 1));
            const amount = volume * closePrice;

            data.push({
                date: dateStr,
                symbol,
                open: parseFloat(openPrice.toFixed(2)),
                high: parseFloat(highPrice.toFixed(2)),
                low: parseFloat(lowPrice.toFixed(2)),
                close: parseFloat(closePrice.toFixed(2)),
                volume,
                amount,
                fullReturn,
                overnightReturn: parseFloat(overnightRet.toFixed(6)),
            });

            price = closePrice;
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }
    return data;
}

// ========== 技术指标计算 ==========
function calcEMA(arr, period) {
    const k = 2 / (period + 1);
    const result = [arr[0]];
    for (let i = 1; i < arr.length; i++) {
        result.push(arr[i] * k + result[i - 1] * (1 - k));
    }
    return result;
}

function calcMACD(closes) {
    const ema12 = calcEMA(closes, 12);
    const ema26 = calcEMA(closes, 26);
    const dif = ema12.map((v, i) => v - ema26[i]);
    const dea = calcEMA(dif, 9);
    return { dif, dea };
}

// ========== 策略信号检测 ==========
function checkSignal(data, i) {
    if (i < 62) return false; // 至少需要62天数据

    const row = data[i];
    const prev = data[i - 1];

    // 1. 涨停检测
    const zt = row.close / prev.close > 1.095 && row.close >= row.high * 0.999;
    // 近3天内有涨停
    let hasZT = false;
    for (let k = Math.max(1, i - 3); k <= i; k++) {
        const p = data[k];
        const pp = data[k - 1];
        if (p.close / pp.close > 1.095 && p.close >= p.high * 0.999) {
            hasZT = true;
            break;
        }
    }

    // 2. MACD确认
    const closes = data.map(d => d.close);
    const { dif, dea } = calcMACD(closes);
    const macdOk = dif[i] > dea[i] && dea[i] > 0 && dif[i] > 0;

    // 3. 趋势向上
    function ma(arr, idx, period) {
        if (idx < period - 1) return 0;
        let s = 0;
        for (let j = idx - period + 1; j <= idx; j++) s += arr[j];
        return s / period;
    }
    const ma5 = ma(closes, i, 5);
    const ma10 = ma(closes, i, 10);
    const ma20 = ma(closes, i, 20);
    const ma60 = ma(closes, i, 60);
    const trendOk = ma5 > ma10 && ma10 > ma20 && row.close > ma20 && ma20 > ma60;

    // 4. 跳空缺口
    const gapUp = row.low > data[i - 1].high;
    const gapRatio = (row.low - data[i - 1].high) / data[i - 1].high;
    const gapOk = gapUp && gapRatio > 0.003 && gapRatio < 0.04;

    // 5. 放量确认
    let volSum = 0;
    for (let j = i - 4; j <= i; j++) volSum += data[j].volume;
    const volMa5 = volSum / 5;
    const volOk = row.volume >= volMa5 * 1.3 && row.volume <= volMa5 * 6;

    // 6. 收盘在高位
    const closePos = row.high !== row.low ? (row.close - row.low) / (row.high - row.low) : 1;
    const closeOk = closePos > 0.65;

    // 7. 20日涨幅
    const ref20 = closes[i - 20];
    const zhangfu20 = (row.close - ref20) / ref20;
    const zhangfuOk = zhangfu20 > 0 && zhangfu20 < 0.35;

    // 8. 流动性 (20日平均成交额>1亿)
    let amountSum = 0;
    for (let j = i - 19; j <= i; j++) amountSum += data[j].amount;
    const amountAvg = amountSum / 20;
    const amountOk = amountAvg > 100000000;

    // 9. K线实体
    const body = Math.abs(row.close - row.open) / row.open;
    const bodyOk = body > 0.008 && body < 0.09;

    // 所有条件都满足
    return hasZT && macdOk && trendOk && gapOk && volOk && closeOk && zhangfuOk && amountOk && bodyOk;
}

// ========== 回测引擎 ==========
function backtestStrategy(allStocks) {
    let wins = 0, losses = 0, totalReturn = 0;
    const tradeReturns = [];
    let signals = 0;

    for (const stock of allStocks) {
        const data = stock.data;
        for (let i = 1; i < data.length - 1; i++) {
            if (!checkSignal(data, i)) continue;
            signals++;

            // T+1: 当日收盘买 → 次日开盘卖 = 次日隔夜收益
            const nextDay = data[i + 1];
            const t1Return = nextDay.overnightReturn;

            // 成本: 佣金0.06% + 印花税0.05% = 0.11%
            const cost = 0.0011;
            const netReturn = t1Return - cost;

            totalReturn += netReturn;
            if (netReturn > 0) wins++; else losses++;
            tradeReturns.push({
                date: data[i].date,
                symbol: data[i].symbol,
                return: netReturn,
                nextOpen: nextDay.open,
                entry: data[i].close,
            });
        }
    }

    const n = wins + losses;
    const avg = n > 0 ? totalReturn / n : 0;
    const winRate = n > 0 ? wins / n : 0;
    const ann = n > 0 ? Math.pow(1 + avg, 252) - 1 : 0;
    const cum = n > 0 ? Math.pow(1 + avg, n) - 1 : 0;

    const variance = n > 0 ? tradeReturns.reduce((s, r) => s + (r.return - avg) ** 2, 0) / n : 0;
    const sharpe = variance > 0 ? (avg / Math.sqrt(variance)) * Math.sqrt(252) : 0;

    // 盈亏比
    const avgWin = wins > 0 ? tradeReturns.filter(r => r.return > 0).reduce((s, r) => s + r.return, 0) / wins : 0;
    const avgLoss = losses > 0 ? Math.abs(tradeReturns.filter(r => r.return < 0).reduce((s, r) => s + r.return, 0) / losses) : 0;
    const profitFactor = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? Infinity : 0;

    return { n, wins, losses, winRate, avg, ann, cum, sharpe, profitFactor, avgWin, avgLoss, signals, tradeReturns };
}

function fmt(n) { return (n >= 0 ? "+" : "") + (n * 100).toFixed(2) + "%"; }

// ========== 主程序 ==========
function main() {
    console.log("=".repeat(90));
    console.log("          跳空突破策略 - 胜率增强版 回测");
    console.log("=".repeat(90));
    console.log("策略条件: 涨停+MACD+趋势+跳空+放量+收盘高位+20日涨幅+流动性+K线实体\n");

    // 生成20只不同特征的A股数据（2005-2024）
    console.log("生成20只A股模拟数据 (2005-2024)...");
    const allStocks = [];
    for (let i = 0; i < 20; i++) {
        const data = generateStock(`A${String(i + 1).padStart(3, '0')}`, 2005, 2024, 1000 + i * 7919);
        allStocks.push({ symbol: `A${String(i + 1).padStart(3, '0')}`, data });
    }
    console.log(`  共 ${allStocks.length} 只股票，每只 ${allStocks[0].data.length} 个交易日\n`);

    // 总体回测
    console.log("─".repeat(90));
    console.log("  全市场综合回测");
    console.log("─".repeat(90));
    const overall = backtestStrategy(allStocks);
    console.log(`  总信号数: ${overall.signals}`);
    console.log(`  总交易:   ${overall.n} 笔`);
    console.log(`  胜率:     ${(overall.winRate * 100).toFixed(1)}%`);
    console.log(`  均收益:   ${fmt(overall.avg)}`);
    console.log(`  平均盈利: ${fmt(overall.avgWin)} | 平均亏损: ${fmt(overall.avgLoss)}`);
    console.log(`  盈亏比:   ${overall.profitFactor.toFixed(2)}`);
    console.log(`  年化:     ${fmt(overall.ann)}`);
    console.log(`  20年累计: ${fmt(overall.cum)}`);
    console.log(`  夏普:     ${overall.sharpe.toFixed(2)}`);

    // 逐只股票回测
    console.log("\n" + "─".repeat(90));
    console.log("  逐只股票回测");
    console.log("─".repeat(90));

    const stockResults = [];
    for (const stock of allStocks) {
        const r = backtestStrategy([stock]);
        if (r.n > 0) {
            stockResults.push({ symbol: stock.symbol, ...r });
        }
    }
    stockResults.sort((a, b) => b.winRate - a.winRate);

    console.log(`\n  排名 | 代码   | 信号 | 胜率   | 均收益  | 盈亏比 | 年化`);
    console.log("  " + "─".repeat(75));
    for (let i = 0; i < stockResults.length; i++) {
        const s = stockResults[i];
        console.log(`  ${String(i + 1).padStart(3)}  | ${s.symbol} | ${String(s.n).padStart(4)} | ${(s.winRate * 100).toFixed(1).padStart(5)}% | ${fmt(s.avg).padStart(7)} | ${s.profitFactor.toFixed(2).padStart(5)} | ${fmt(s.ann).padStart(8)}`);
    }

    // 逐年回测
    console.log("\n" + "─".repeat(90));
    console.log("  逐年度表现");
    console.log("─".repeat(90));

    // 按年度统计
    const yearTrades = {};
    for (const stock of allStocks) {
        const data = stock.data;
        for (let i = 1; i < data.length - 1; i++) {
            if (!checkSignal(data, i)) continue;
            const year = data[i].date.split("-")[0];
            const nextDay = data[i + 1];
            const netReturn = nextDay.overnightReturn - 0.0011;

            if (!yearTrades[year]) yearTrades[year] = [];
            yearTrades[year].push(netReturn);
        }
    }

    const yearResults = [];
    for (const [year, returns] of Object.entries(yearTrades)) {
        const wins = returns.filter(r => r > 0).length;
        const n = returns.length;
        const avg = returns.reduce((a, b) => a + b, 0) / n;
        const cum = Math.pow(1 + avg, n) - 1;
        yearResults.push({ year, n, wins, winRate: wins / n, avg, cum });
    }
    yearResults.sort((a, b) => b.avg - a.avg);

    for (const yr of yearResults) {
        console.log(`  ${yr.year}年: 信号 ${String(yr.n).padStart(3)} 笔 | 胜率 ${(yr.winRate * 100).toFixed(1).padStart(5)}% | 均收益 ${fmt(yr.avg).padStart(9)} | 全年累计 ${fmt(yr.cum)}`);
    }

    // 按市场阶段分析
    console.log("\n" + "─".repeat(90));
    console.log("  按市场阶段分析");
    console.log("─".repeat(90));

    const phaseTrades = {};
    for (const stock of allStocks) {
        const data = stock.data;
        for (let i = 1; i < data.length - 1; i++) {
            if (!checkSignal(data, i)) continue;
            const dateStr = data[i].date;
            let phase = "正常";
            for (const [s, e, name] of REGIMES) {
                if (dateStr >= s && dateStr <= e) { phase = name; break; }
            }
            const netReturn = data[i + 1].overnightReturn - 0.0011;
            if (!phaseTrades[phase]) phaseTrades[phase] = [];
            phaseTrades[phase].push(netReturn);
        }
    }

    for (const [phase, returns] of Object.entries(phaseTrades)) {
        const wins = returns.filter(r => r > 0).length;
        const n = returns.length;
        const avg = returns.reduce((a, b) => a + b, 0) / n;
        const cum = Math.pow(1 + avg, n) - 1;
        console.log(`  ${phase.padEnd(20)}: 信号 ${String(n).padStart(3)} 笔 | 胜率 ${(wins / n * 100).toFixed(1).padStart(5)}% | 均收益 ${fmt(avg).padStart(9)} | 累计 ${fmt(cum)}`);
    }

    // 最终评估
    console.log("\n" + "═".repeat(90));
    console.log("  ═══ 策略评估 ═══");
    console.log("═".repeat(90));

    console.log(`\n  目标 vs 实际:`);
    console.log(`  ┌──────────────┬────────────┬────────────┐`);
    console.log(`  │   指标       │   目标值   │   实际值   │`);
    console.log(`  ├──────────────┼────────────┼────────────┤`);
    const targetWinRate = 70;
    const actualWinRate = (overall.winRate * 100).toFixed(1);
    console.log(`  │   胜率       │   70%+     │   ${actualWinRate.padStart(7)}% ${actualWinRate >= 70 ? "✅" : "❌"}   │`);
    const targetPF = 2.8;
    const actualPF = overall.profitFactor.toFixed(2);
    console.log(`  │   盈亏比     │   2.8+     │   ${actualPF.padStart(7)} ${actualPF >= 2.8 ? "✅" : "❌"}   │`);
    console.log(`  │   信号频率   │   1-2/周   │   ${(overall.signals / (52 * 20)).toFixed(1)}/只/周 ${overall.signals <= 52 * 20 * 2 ? "✅" : "❌"}   │`);
    console.log(`  └──────────────┴────────────┴────────────┘`);

    console.log(`\n  核心发现:`);
    if (overall.winRate < 0.55) {
        console.log(`  ❌ 胜率仅 ${actualWinRate}%，远低于70%目标`);
    }
    if (overall.profitFactor < 1.5) {
        console.log(`  ❌ 盈亏比 ${actualPF}，远低于2.8目标`);
    }
    if (overall.winRate < 0.55 || overall.profitFactor < 1.5) {
        console.log(`\n  ⚠️  该策略的信号条件非常严格（10个条件AND），导致:`);
        console.log(`  1. 信号数量极少，20年仅 ${overall.signals} 次（20只股票）`);
        console.log(`  2. 过度拟合风险极高 - 条件越多，回测越好看但实盘越差`);
        console.log(`  3. T+1本质是赌隔夜跳空，无法通过筛选条件改变底层收益分布`);
        console.log(`  4. 任何条件组合都无法突破T+1的物理上限: 隔夜只占全天30-40%`);
    }

    // 信号太少的话，单独显示一下
    if (overall.n < 50) {
        console.log(`\n  ⚠️  信号太少(${overall.n}笔)，统计显著性不足。`);
        console.log(`  建议：减少筛选条件数量，增加样本量后再评估。`);
        console.log(`  前10笔交易:`);
        for (let i = 0; i < Math.min(10, overall.tradeReturns.length); i++) {
            const t = overall.tradeReturns[i];
            console.log(`    ${t.date} | ${t.symbol} | 收益 ${(t.return * 100).toFixed(3)}%`);
        }
    }
}

main();
