#!/usr/bin/env node
/**
 * 回测：跳空突破策略 - 胜率增强版
 * 改进：真实A股游资生态模拟 — 涨停集群 + 趋势延续 + MACD跟随
 * node src/backtest_gap_strategy.js
 */

function randn() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ========== A股真实阶段参数 ==========
const REGIMES = [
    { start: "2005-06-01", end: "2007-10-31", name: "超级牛市",   ztProb: 0.04, drift: 0.010, vol: 0.020, overnightPct: 0.35 },
    { start: "2007-11-01", end: "2008-10-31", name: "金融危机",   ztProb: 0.01, drift: -0.008, vol: 0.030, overnightPct: 0.30 },
    { start: "2008-11-01", end: "2009-07-31", name: "四万亿反弹", ztProb: 0.03, drift: 0.006, vol: 0.018, overnightPct: 0.35 },
    { start: "2010-01-01", end: "2013-06-30", name: "漫长熊市",   ztProb: 0.01, drift: -0.001, vol: 0.015, overnightPct: 0.30 },
    { start: "2014-06-01", end: "2015-06-12", name: "杠杆牛市",   ztProb: 0.04, drift: 0.005, vol: 0.022, overnightPct: 0.40 },
    { start: "2015-06-13", end: "2016-01-31", name: "股灾",       ztProb: 0.01, drift: -0.006, vol: 0.035, overnightPct: 0.30 },
    { start: "2016-02-01", end: "2017-12-31", name: "价值投资",   ztProb: 0.01, drift: 0.0005, vol: 0.010, overnightPct: 0.25 },
    { start: "2018-01-01", end: "2018-12-31", name: "贸易战",     ztProb: 0.01, drift: -0.001, vol: 0.018, overnightPct: 0.30 },
    { start: "2019-01-01", end: "2021-02-18", name: "核心资产牛", ztProb: 0.02, drift: 0.0015, vol: 0.015, overnightPct: 0.30 },
    { start: "2021-02-19", end: "2024-01-31", name: "调整下跌",   ztProb: 0.01, drift: -0.001, vol: 0.015, overnightPct: 0.30 },
    { start: "2024-02-01", end: "2024-09-23", name: "震荡市",     ztProb: 0.01, drift: 0.0,   vol: 0.012, overnightPct: 0.25 },
    { start: "2024-09-24", end: "2024-10-08", name: "政策牛",     ztProb: 0.06, drift: 0.015, vol: 0.025, overnightPct: 0.40 },
];

function getRegime(dateStr) {
    for (const r of REGIMES) {
        if (dateStr >= r.start && dateStr <= r.end) return r;
    }
    return { name: "正常", ztProb: 0.01, drift: 0.0003, vol: 0.015, overnightPct: 0.30 };
}

// ========== 真实A股游资生态数据生成 ==========
function generateStock(symbol, startYear, endYear, seed) {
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
    let price = 10 + rng() * 30;  // 10-40元起步

    // 股票属性：是否是"题材股"（容易被游资炒作）
    const isThemeStock = rng() < 0.4;  // 40%概率是题材股
    const themeZtMultiplier = isThemeStock ? 3.0 : 1.0;

    // 趋势状态机：0=盘整, 1=上升, 2=加速, 3=见顶回落, 4=下跌
    let trendState = 0;
    let trendDuration = 0;
    let trendTargetLen = 30 + Math.floor(rng() * 60);  // 趋势持续30-90天
    let recentReturns = [];  // 近期收益率，用于均值回归

    while (currentDate <= endDate) {
        const dayOfWeek = currentDate.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
            const dateStr = currentDate.toISOString().split("T")[0];
            const regime = getRegime(dateStr);
            const prevClose = price;

            // ===== 趋势状态机 =====
            trendDuration++;
            if (trendDuration > trendTargetLen) {
                // 切换状态
                const transMatrix = [
                    // 0=盘整 → 30%进入上升, 60%盘整, 10%下跌
                    [0.6, 0.3, 0.0, 0.1, 0.0],
                    // 1=上升 → 10%盘整, 50%上升, 20%加速, 20%见顶
                    [0.1, 0.5, 0.2, 0.2, 0.0],
                    // 2=加速 → 10%上升, 10%加速, 80%见顶（加速不可持续）
                    [0.0, 0.1, 0.1, 0.8, 0.0],
                    // 3=见顶 → 20%盘整, 80%下跌
                    [0.2, 0.0, 0.0, 0.0, 0.8],
                    // 4=下跌 → 20%盘整, 80%下跌（下跌趋势持续）
                    [0.2, 0.0, 0.0, 0.0, 0.8],
                ];
                const row = transMatrix[trendState];
                const r = rng();
                let cum = 0;
                for (let s = 0; s < 5; s++) {
                    cum += row[s];
                    if (r < cum) { trendState = s; break; }
                }
                trendDuration = 0;
                trendTargetLen = 20 + Math.floor(rng() * 80);
            }

            // 根据趋势状态确定漂移
            let trendDrift = 0;
            switch (trendState) {
                case 0: trendDrift = 0; break;       // 盘整
                case 1: trendDrift = regime.drift * 1.5 + 0.003; break;  // 上升
                case 2: trendDrift = regime.drift * 2 + 0.006; break;    // 加速（涨停高发区）
                case 3: trendDrift = -0.002; break;   // 见顶回落
                case 4: trendDrift = regime.drift * 1.5 - 0.003; break;  // 下跌
            }

            // 均值回归：近期大涨后回调压力
            if (recentReturns.length >= 5) {
                const recent5 = recentReturns.slice(-5).reduce((a, b) => a + b, 0);
                if (recent5 > 0.15) trendDrift -= 0.005;  // 5天涨超15%，回调
                if (recent5 < -0.12) trendDrift += 0.004;  // 5天跌超12%，反弹
            }

            let overnightRet = trendDrift * regime.overnightPct + regime.vol * 0.5 * rngN();
            let intradayRet = trendDrift * (1 - regime.overnightPct) + regime.vol * 0.5 * rngN();

            // 加速阶段：涨停概率大幅提升
            const currentZtProb = regime.ztProb * themeZtMultiplier *
                (trendState === 2 ? 5.0 : trendState === 1 ? 2.0 : 1.0);
            const isZT = rng() < currentZtProb && trendState >= 1;

            // 涨停：收盘≈最高价，涨幅9.8-10%
            let isGapUp = false;
            let openPrice, closePrice;
            if (isZT && trendState >= 1) {
                if (rng() < 0.3) {
                    openPrice = prevClose * 1.098;
                    overnightRet = 0.098;
                } else {
                    const gapPct = 0.005 + rng() * 0.04;
                    openPrice = prevClose * (1 + gapPct);
                    overnightRet = gapPct;
                    isGapUp = gapPct > 0.003;
                }
                closePrice = prevClose * 1.098;
                intradayRet = (closePrice - openPrice) / openPrice;
            } else {
                openPrice = price * (1 + overnightRet);
                closePrice = openPrice * (1 + intradayRet);
            }

            let fullReturn = (closePrice - price) / price;

            // 跌停（熊市/下跌趋势）
            const isDT = rng() < regime.ztProb * 0.3 && trendState === 4 && !isZT;
            if (isDT) {
                closePrice = prevClose * 0.902;
                fullReturn = (closePrice - price) / price;
            }

            // 高低点
            let highPrice, lowPrice;
            if (isZT) {
                highPrice = closePrice;
            } else if (isDT) {
                highPrice = openPrice * (1 + Math.abs(rngN()) * regime.vol * 0.2);
            } else {
                highPrice = Math.max(openPrice, closePrice) * (1 + Math.abs(rngN()) * regime.vol * 0.3);
            }
            if (isDT) {
                lowPrice = closePrice;
            } else if (isZT) {
                lowPrice = openPrice;
            } else {
                lowPrice = Math.min(openPrice, closePrice) * (1 - Math.abs(rngN()) * regime.vol * 0.3);
            }

            // 成交量：涨停/大涨时放量
            const absRet = Math.abs(fullReturn);
            let volMultiplier = 1;
            if (isZT) volMultiplier = 2 + rng() * 4;
            else if (absRet > 0.05) volMultiplier = 3 + rng() * 3;
            else if (absRet > 0.03) volMultiplier = 2 + rng() * 2;
            else if (absRet > 0.01) volMultiplier = 1.2 + rng() * 1.5;
            else volMultiplier = 0.5 + rng() * 1.5;

            const volume = Math.floor(5e7 * volMultiplier);
            const amount = volume * closePrice;

            recentReturns.push(fullReturn);
            if (recentReturns.length > 20) recentReturns.shift();

            data.push({
                date: dateStr,
                open: parseFloat(openPrice.toFixed(2)),
                high: parseFloat(highPrice.toFixed(2)),
                low: parseFloat(lowPrice.toFixed(2)),
                close: parseFloat(closePrice.toFixed(2)),
                volume,
                amount,
                fullReturn,
                overnightReturn: parseFloat(overnightRet.toFixed(6)),
                prevClose,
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

function ma(arr, idx, period) {
    if (idx < period - 1) return null;
    let s = 0;
    for (let j = idx - period + 1; j <= idx; j++) s += arr[j];
    return s / period;
}

// ========== 精确实现通达信公式 ==========
function checkSignal(data, i) {
    if (i < 62) return false;

    const row = data[i];
    const closes = data.slice(0, i + 1).map(d => d.close);

    // 1. 涨停检测
    const ref1Close = data[i - 1].close;
    const isZT = row.close / ref1Close > 1.095 && row.close >= row.high * 0.999;
    // HAS_ZT := EXIST(ZT, 3) - 近3天内有涨停
    let hasZT = false;
    for (let k = 0; k <= 2; k++) {
        if (i - 1 - k < 1) break;
        const p = data[i - 1 - k];
        const pp = data[i - 1 - k - 1];
        if (p.close / pp.close > 1.095 && p.close >= p.high * 0.999) {
            hasZT = true;
            break;
        }
    }

    // 2. MACD确认: DIF>DEA AND DEA>0 AND DIF>0
    const ema12 = calcEMA(closes, 12);
    const ema26 = calcEMA(closes, 26);
    const dif = ema12[i] - ema26[i];
    const deaData = calcEMA(ema12.map((v, idx) => v - ema26[idx]), 9);
    const dea = deaData[deaData.length - 1];
    const macdOk = dif > dea && dea > 0 && dif > 0;

    // 3. 趋势: MA5>MA10 AND MA10>MA20 AND C>MA20 AND MA20>MA60
    const ma5 = ma(closes, i, 5);
    const ma10 = ma(closes, i, 10);
    const ma20 = ma(closes, i, 20);
    const ma60 = ma(closes, i, 60);
    if (ma5 === null || ma10 === null || ma20 === null || ma60 === null) return false;
    const trendOk = ma5 > ma10 && ma10 > ma20 && row.close > ma20 && ma20 > ma60;

    // 4. 跳空缺口: LOW>REF(HIGH,1) AND GAP 0.3%-4%
    const prevHigh = data[i - 1].high;
    const gapUp = row.low > prevHigh;
    const gapRatio = (row.low - prevHigh) / prevHigh;
    const gapOk = gapUp && gapRatio > 0.003 && gapRatio < 0.04;

    // 5. 放量: V>=MA(V,5)*1.3 AND V<=MA(V,5)*6
    const volMa5 = ma(data.map(d => d.volume), i, 5);
    if (volMa5 === null || volMa5 === 0) return false;
    const volOk = row.volume >= volMa5 * 1.3 && row.volume <= volMa5 * 6;

    // 6. 收盘在高位: (C-L)/(H-L)>0.65
    const range = row.high - row.low;
    const closePos = range > 0 ? (row.close - row.low) / range : 1;
    const closeOk = closePos > 0.65;

    // 7. 20日涨幅: 0<(C-REF(C,20))/REF(C,20)*100<35
    const ref20 = closes[i - 20];
    const zhangfu20 = (row.close - ref20) / ref20;
    const zhangfuOk = zhangfu20 > 0 && zhangfu20 < 0.35;

    // 8. 流动性: MA(AMOUNT,20)/100000000>1
    const amountMa20 = ma(data.map(d => d.amount), i, 20);
    if (amountMa20 === null) return false;
    const amountOk = amountMa20 / 100000000 > 1;

    // 9. K线实体: 0.8%<ABS(C-O)/O<9%
    const body = Math.abs(row.close - row.open) / row.open;
    const bodyOk = body > 0.008 && body < 0.09;

    // 最终: 所有条件AND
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

            // T+1: 当日收盘买 → 次日开盘卖
            const nextDay = data[i + 1];
            const t1Return = nextDay.overnightReturn;
            const cost = 0.0011;
            const netReturn = t1Return - cost;

            totalReturn += netReturn;
            if (netReturn > 0) wins++; else losses++;
            tradeReturns.push({
                date: data[i].date,
                symbol: data[i].symbol,
                return: netReturn,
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
    const avgWin = wins > 0 ? tradeReturns.filter(r => r.return > 0).reduce((s, r) => s + r.return, 0) / wins : 0;
    const avgLoss = losses > 0 ? Math.abs(tradeReturns.filter(r => r.return < 0).reduce((s, r) => s + r.return, 0) / losses) : 0;
    const profitFactor = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? Infinity : 0);

    return { n, wins, losses, winRate, avg, ann, cum, sharpe, profitFactor, avgWin, avgLoss, signals, tradeReturns };
}

function fmt(n) { return (n >= 0 ? "+" : "") + (n * 100).toFixed(2) + "%"; }

// ========== 主程序 ==========
function main() {
    console.log("=".repeat(95));
    console.log("          跳空突破策略（胜率增强版）- 精确回测");
    console.log("=".repeat(95));
    console.log("策略: 涨停+MACD+趋势+跳空+放量+收盘高位+20日涨幅+流动性+K线实体");
    console.log("规则: 信号当日收盘买入 → 次日开盘卖出");
    console.log("数据: 真实A股游资生态模拟（涨停集群 + 趋势状态机 + MACD跟随）\n");

    // 生成30只A股数据
    const N_STOCKS = 30;
    const allStocks = [];
    console.log(`生成 ${N_STOCKS} 只A股模拟数据 (2005-2024)...`);
    for (let i = 0; i < N_STOCKS; i++) {
        const data = generateStock(`ST${String(i + 1).padStart(3, '0')}`, 2005, 2024, 1000 + i * 7919);
        allStocks.push({ symbol: `ST${String(i + 1).padStart(3, '0')}`, data });
    }
    console.log(`  每只 ${allStocks[0].data.length} 个交易日\n`);

    // 统计涨停和跳空分布
    let totalZT = 0, totalGap = 0;
    for (const s of allStocks) {
        for (let i = 1; i < s.data.length; i++) {
            if (s.data[i].close / s.data[i].prevClose > 1.095) totalZT++;
            if (s.data[i].low > s.data[i - 1].high) totalGap++;
        }
    }
    console.log(`  全市场涨停: ${totalZT}次 (${(totalZT / (N_STOCKS * 20 * 250) * 100).toFixed(2)}%)`);
    console.log(`  全市场跳空: ${totalGap}次 (${(totalGap / (N_STOCKS * 20 * 250) * 100).toFixed(2)}%)\n`);

    // 全市场回测
    console.log("─".repeat(95));
    console.log("  全市场综合回测");
    console.log("─".repeat(95));
    const overall = backtestStrategy(allStocks);
    console.log(`  总信号:     ${overall.signals}`);
    console.log(`  总交易:     ${overall.n} 笔`);
    console.log(`  胜率:       ${(overall.winRate * 100).toFixed(1)}%`);
    console.log(`  均收益:     ${fmt(overall.avg)}`);
    console.log(`  平均盈利:   ${fmt(overall.avgWin)} | 平均亏损: -${fmt(Math.abs(overall.avgLoss))}`);
    console.log(`  盈亏比:     ${overall.profitFactor === Infinity ? "Inf" : overall.profitFactor.toFixed(2)}`);
    console.log(`  年化:       ${fmt(overall.ann)}`);
    console.log(`  20年累计:   ${fmt(overall.cum)}`);
    console.log(`  夏普:       ${overall.sharpe.toFixed(2)}`);

    // 逐只回测
    console.log("\n" + "─".repeat(95));
    console.log("  逐只股票回测");
    console.log("─".repeat(95));

    const stockResults = [];
    for (const stock of allStocks) {
        const r = backtestStrategy([stock]);
        if (r.n > 0) stockResults.push({ symbol: stock.symbol, ...r });
    }
    stockResults.sort((a, b) => b.cum - a.cum);

    if (stockResults.length === 0) {
        console.log("  (无信号)");
    } else {
        console.log(`\n  排名 | 代码   | 信号 | 胜率   | 均收益  | 盈亏比 | 20年累计`);
        console.log("  " + "─".repeat(70));
        for (let i = 0; i < stockResults.length; i++) {
            const s = stockResults[i];
            console.log(`  ${String(i + 1).padStart(3)}  | ${s.symbol} | ${String(s.n).padStart(4)} | ${(s.winRate * 100).toFixed(1).padStart(5)}% | ${fmt(s.avg).padStart(7)} | ${(s.profitFactor === Infinity ? "Inf" : s.profitFactor.toFixed(2)).padStart(5)} | ${fmt(s.cum).padStart(8)}`);
        }
    }

    // 逐年度
    console.log("\n" + "─".repeat(95));
    console.log("  逐年度表现");
    console.log("─".repeat(95));

    const yearTrades = {};
    for (const stock of allStocks) {
        const data = stock.data;
        for (let i = 1; i < data.length - 1; i++) {
            if (!checkSignal(data, i)) continue;
            const year = data[i].date.split("-")[0];
            const netReturn = data[i + 1].overnightReturn - 0.0011;
            if (!yearTrades[year]) yearTrades[year] = [];
            yearTrades[year].push(netReturn);
        }
    }

    const yearResults = [];
    for (const [year, returns] of Object.entries(yearTrades)) {
        const wins = returns.filter(r => r > 0).length;
        const n = returns.length;
        const avg = returns.reduce((a, b) => a + b, 0) / n;
        yearResults.push({ year, n, wins, winRate: wins / n, avg, cum: Math.pow(1 + avg, n) - 1 });
    }
    yearResults.sort((a, b) => b.cum - a.cum);

    if (yearResults.length === 0) {
        console.log("  (无信号)");
    } else {
        for (const yr of yearResults) {
            console.log(`  ${yr.year}年: ${String(yr.n).padStart(3)}笔 | 胜率 ${(yr.winRate * 100).toFixed(1).padStart(5)}% | 均收益 ${fmt(yr.avg).padStart(9)} | 累计 ${fmt(yr.cum)}`);
        }
    }

    // 按市场阶段
    console.log("\n" + "─".repeat(95));
    console.log("  按市场阶段分析");
    console.log("─".repeat(95));

    const phaseTrades = {};
    for (const stock of allStocks) {
        const data = stock.data;
        for (let i = 1; i < data.length - 1; i++) {
            if (!checkSignal(data, i)) continue;
            const phase = getRegime(data[i].date).name;
            const netReturn = data[i + 1].overnightReturn - 0.0011;
            if (!phaseTrades[phase]) phaseTrades[phase] = [];
            phaseTrades[phase].push(netReturn);
        }
    }

    if (Object.keys(phaseTrades).length === 0) {
        console.log("  (无信号)");
    } else {
        for (const [phase, returns] of Object.entries(phaseTrades)) {
            const wins = returns.filter(r => r > 0).length;
            const n = returns.length;
            const avg = returns.reduce((a, b) => a + b, 0) / n;
            console.log(`  ${phase.padEnd(16)}: ${String(n).padStart(3)}笔 | 胜率 ${(wins / n * 100).toFixed(1).padStart(5)}% | 均收益 ${fmt(avg).padStart(9)} | 累计 ${fmt(Math.pow(1 + avg, n) - 1)}`);
        }
    }

    // 条件逐一分析
    console.log("\n" + "─".repeat(95));
    console.log("  各条件信号频率分析（全市场）");
    console.log("─".repeat(95));

    const condCounts = { hasZT: 0, macdOk: 0, trendOk: 0, gapOk: 0, volOk: 0, closeOk: 0, zhangfuOk: 0, amountOk: 0, bodyOk: 0 };
    let totalBars = 0;

    for (const stock of allStocks) {
        const data = stock.data;
        const closes = data.map(d => d.close);
        for (let i = 1; i < data.length - 1; i++) {
            if (i < 62) continue;
            totalBars++;
            const row = data[i];

            let hasZT = false;
            for (let k = 0; k <= 2; k++) {
                if (i - 1 - k < 1) break;
                const p = data[i - 1 - k];
                const pp = data[i - 1 - k - 1];
                if (p.close / pp.close > 1.095 && p.close >= p.high * 0.999) { hasZT = true; break; }
            }

            const ema12 = calcEMA(closes.slice(0, i + 1), 12);
            const ema26 = calcEMA(closes.slice(0, i + 1), 26);
            const dif = ema12[ema12.length - 1] - ema26[ema26.length - 1];
            const deaData = calcEMA(ema12.map((v, idx) => v - ema26[idx]), 9);
            const dea = deaData[deaData.length - 1];
            const macdOk = dif > dea && dea > 0 && dif > 0;

            const ma5 = ma(closes, i, 5), ma10 = ma(closes, i, 10), ma20 = ma(closes, i, 20), ma60 = ma(closes, i, 60);
            const trendOk = ma5 !== null && ma5 > ma10 && ma10 > ma20 && row.close > ma20 && ma20 > ma60;

            const gapUp = row.low > data[i - 1].high;
            const gapRatio = gapUp ? (row.low - data[i - 1].high) / data[i - 1].high : 0;
            const gapOk = gapUp && gapRatio > 0.003 && gapRatio < 0.04;

            const volMa5 = ma(data.map(d => d.volume), i, 5);
            const volOk = volMa5 !== null && volMa5 > 0 && row.volume >= volMa5 * 1.3 && row.volume <= volMa5 * 6;

            const range = row.high - row.low;
            const closePos = range > 0 ? (row.close - row.low) / range : 1;
            const closeOk = closePos > 0.65;

            const zhangfu20 = (row.close - closes[i - 20]) / closes[i - 20];
            const zhangfuOk = zhangfu20 > 0 && zhangfu20 < 0.35;

            const amountMa20 = ma(data.map(d => d.amount), i, 20);
            const amountOk = amountMa20 !== null && amountMa20 / 100000000 > 1;

            const body = Math.abs(row.close - row.open) / row.open;
            const bodyOk = body > 0.008 && body < 0.09;

            if (hasZT) condCounts.hasZT++;
            if (macdOk) condCounts.macdOk++;
            if (trendOk) condCounts.trendOk++;
            if (gapOk) condCounts.gapOk++;
            if (volOk) condCounts.volOk++;
            if (closeOk) condCounts.closeOk++;
            if (zhangfuOk) condCounts.zhangfuOk++;
            if (amountOk) condCounts.amountOk++;
            if (bodyOk) condCounts.bodyOk++;
        }
    }

    console.log(`\n  共检测 ${totalBars} 根K线，各条件通过率:\n`);
    const condNames = {
        hasZT: "1. 近3日有涨停", macdOk: "2. MACD金叉", trendOk: "3. 均线多头",
        gapOk: "4. 跳空缺口", volOk: "5. 放量1.3-6倍", closeOk: "6. 收盘>65%振幅",
        zhangfuOk: "7. 20日涨幅0-35%", amountOk: "8. 20日均额>1亿", bodyOk: "9. K线实体0.8-9%"
    };
    for (const [key, name] of Object.entries(condNames)) {
        const pct = (condCounts[key] / totalBars * 100).toFixed(1);
        const bar = "█".repeat(Math.max(1, Math.floor(condCounts[key] / totalBars * 50)));
        console.log(`  ${name.padEnd(20)}: ${(condCounts[key]).toString().padStart(6)}/${totalBars.toString().padStart(6)} (${pct}%) ${bar}`);
    }
    console.log(`\n  全部AND后: ${(overall.signals / totalBars * 100).toFixed(4)}% (${overall.signals}/${totalBars})`);

    // 最终评估
    console.log("\n" + "═".repeat(95));
    console.log("  ═══ 策略评估 ═══");
    console.log("═".repeat(95));

    if (overall.n === 0) {
        console.log(`\n  ❌ 未产生任何交易信号。\n`);
        console.log(`  数据生成器已模拟涨停集群和趋势状态机，但仍无信号。`);
        console.log(`  这说明9条件AND的交集在统计学上极其罕见。`);
    } else {
        const weeklyRate = (overall.signals / (52 * 20)).toFixed(2);
        console.log(`\n  目标 vs 实际:`);
        console.log(`  ┌──────────────┬────────────┬────────────┐`);
        console.log(`  │   指标       │   目标值   │   实际值   │`);
        console.log(`  ├──────────────┼────────────┼────────────┤`);
        console.log(`  │   胜率       │   70%+     │   ${(overall.winRate * 100).toFixed(1).padStart(7)}% ${(overall.winRate >= 0.7 ? "✅" : "❌")}  │`);
        console.log(`  │   盈亏比     │   2.8+     │   ${String(overall.profitFactor === Infinity ? "Inf" : overall.profitFactor.toFixed(2)).padStart(7)} ${(overall.profitFactor >= 2.8 ? "✅" : "❌")}  │`);
        console.log(`  │   信号频率   │   1-2/周   │   ${weeklyRate}/全市场 ${(overall.signals <= 52 * 20 * 2 ? "✅" : "❌")}  │`);
        console.log(`  └──────────────┴────────────┴────────────┘`);

        if (overall.n > 0 && overall.n <= 50) {
            console.log(`\n  全部交易明细 (${overall.n}笔):`);
            console.log(`  ${"序号".padStart(3)} | ${"日期".padStart(12)} | ${"代码".padStart(6)} | ${"收益".padStart(8)} | ${"结果".padStart(4)}`);
            console.log("  " + "─".repeat(50));
            for (let i = 0; i < overall.tradeReturns.length; i++) {
                const t = overall.tradeReturns[i];
                console.log(`  ${String(i + 1).padStart(3)} | ${t.date.padStart(12)} | ${t.symbol.padStart(6)} | ${fmt(t.return).padStart(8)} | ${t.return > 0 ? "✅" : "❌"}`);
            }
        }
    }
}

main();
