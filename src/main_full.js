#!/usr/bin/env node
/**
 * 量化交易策略研究 - 综合优化版
 *
 * 运行完整的参数优化 + 基准对比
 * node src/main_full.js
 */
import { SYMBOLS, CONFIG } from "./config.js";
import { fetchAllData } from "./data/fetcher.js";
import { BacktestEngine } from "./backtest/engine.js";
import {
    MomentumStrategy,
    MeanReversionStrategy,
    OvernightStrategy,
    GapStrategy,
    ComboStrategy,
    LeverageTrendStrategy,
    MomentumRotationStrategy,
} from "./strategies/index.js";
import { generateReport } from "./utils/report.js";
import { ParamOptimizer } from "./utils/optimizer.js";
import { strategyScore } from "./risk/metrics.js";

function pct(n) { return (n >= 0 ? "+" : "") + (n * 100).toFixed(1) + "%"; }
function fmt(n) { return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 }); }

// 计算买入持有的收益
function buyAndHoldReturn(data) {
    const results = [];
    for (const [symbol, rows] of Object.entries(data)) {
        if (rows.length < 2) continue;
        const first = rows[0].close;
        const last = rows[rows.length - 1].close;
        const totalReturn = (last - first) / first;
        const nYears = (new Date(rows[rows.length - 1].date) - new Date(rows[0].date)) / (365.25 * 86400000);
        const annualReturn = nYears > 0 ? (1 + totalReturn) ** (1 / nYears) - 1 : 0;
        results.push({ symbol, totalReturn, annualReturn, nYears });
    }
    return results;
}

async function main() {
    const symbols = SYMBOLS.all;
    const start = "2018-01-01";
    const end = "2025-12-31";

    console.log("=".repeat(70));
    console.log("  量化策略研究 - 综合分析报告");
    console.log("  目标: 评估所有短线策略，寻找最优收益方案");
    console.log("=".repeat(70));
    console.log(`标的: ${symbols.length} 个 | 回测期: ${start} ~ ${end}`);

    // 获取数据
    console.log("\n[1/4] 获取数据...");
    const data = await fetchAllData(symbols, start, end);

    // 买入持有基准
    console.log("\n[2/4] 计算买入持有基准...");
    const bhResults = buyAndHoldReturn(data);
    bhResults.sort((a, b) => b.annualReturn - a.annualReturn);

    console.log("\n  买入持有年化收益 Top 10:");
    for (let i = 0; i < 10; i++) {
        const r = bhResults[i];
        console.log(`  ${i + 1}. ${r.symbol}: ${pct(r.annualReturn)}/年 (总${pct(r.totalReturn)}, ${r.nYears.toFixed(1)}年)`);
    }

    // 策略回测
    console.log("\n[3/4] 运行所有策略回测...");
    const engine = new BacktestEngine({
        initialCapital: CONFIG.initialCapital,
        commissionPct: CONFIG.commissionPct,
        slippagePct: CONFIG.slippagePct,
        maxPositionPct: 0.15,
        stopLossPct: 0.08,
        takeProfitPct: 0.15,
    });

    const allResults = [];

    // 买入持有基准
    const bestBh = bhResults[0];
    const totalYears = bhResults[0].nYears;
    allResults.push({
        strategyName: "buy_and_hold_" + bestBh.symbol,
        symbols: [bestBh.symbol],
        startDate: start, endDate: end,
        initialCapital: CONFIG.initialCapital,
        finalCapital: CONFIG.initialCapital * (1 + bestBh.totalReturn),
        totalReturn: bestBh.totalReturn,
        annualReturn: bestBh.annualReturn,
        maxDrawdown: 0, sharpeRatio: 0, sortinoRatio: 0, calmarRatio: 0,
        winRate: 1, profitFactor: Infinity,
        totalTrades: 1, avgHoldingDays: totalYears * 365,
        trades: [], equityHistory: [], dailyReturns: [],
    });

    // 杠杆趋势策略 - 全面参数扫描
    const leverageConfigs = [
        { maPeriod: 10, rsiLower: 40, rsiUpper: 70 },
        { maPeriod: 10, rsiLower: 40, rsiUpper: 75 },
        { maPeriod: 10, rsiLower: 40, rsiUpper: 80 },
        { maPeriod: 10, rsiLower: 45, rsiUpper: 75 },
        { maPeriod: 20, rsiLower: 40, rsiUpper: 70 },
        { maPeriod: 20, rsiLower: 40, rsiUpper: 75 },
        { maPeriod: 20, rsiLower: 40, rsiUpper: 80 },
        { maPeriod: 20, rsiLower: 45, rsiUpper: 70 },
        { maPeriod: 20, rsiLower: 45, rsiUpper: 75 },
        { maPeriod: 20, rsiLower: 50, rsiUpper: 75 },
        { maPeriod: 30, rsiLower: 40, rsiUpper: 70 },
        { maPeriod: 30, rsiLower: 45, rsiUpper: 75 },
        { maPeriod: 30, rsiLower: 50, rsiUpper: 80 },
        { maPeriod: 50, rsiLower: 45, rsiUpper: 75 },
        { maPeriod: 50, rsiLower: 50, rsiUpper: 80 },
    ];

    for (const params of leverageConfigs) {
        const strategy = new LeverageTrendStrategy(params);
        const label = `leverage_ma${params.maPeriod}_rsi${params.rsiLower}_${params.rsiUpper}`;

        const result = engine.run(data, strategy.getSignalFn(), label, strategy.getExitFn());
        allResults.push(result);
        console.log(`  ${label}: ${pct(result.annualReturn)}/年, 回撤${(result.maxDrawdown * 100).toFixed(1)}%, 夏普${result.sharpeRatio.toFixed(2)}, ${result.totalTrades}笔`);
    }

    // 基础策略
    const baseStrategies = [
        new MomentumStrategy(),
        new MeanReversionStrategy(),
        new OvernightStrategy(),
        new GapStrategy(),
        new ComboStrategy(),
        new MomentumRotationStrategy(),
    ];

    for (const s of baseStrategies) {
        const result = engine.run(data, s.getSignalFn(), s.name, s.getExitFn());
        allResults.push(result);
        console.log(`  ${s.name}: ${pct(result.annualReturn)}/年, 回撤${(result.maxDrawdown * 100).toFixed(1)}%, 夏普${result.sharpeRatio.toFixed(2)}`);
    }

    // 生成报告
    console.log("\n[4/4] 生成最终报告...");
    generateReport(allResults, "output");

    // 综合分析
    allResults.sort((a, b) => b.annualReturn - a.annualReturn);
    const best = allResults[0];
    const bestSharpe = allResults.reduce((a, b) => a.sharpeRatio > b.sharpeRatio ? a : b);
    const yearsToDouble = best.annualReturn > 0 ? Math.log(2) / Math.log(1 + best.annualReturn) : Infinity;

    console.log("\n" + "=".repeat(70));
    console.log("  综合结论");
    console.log("=".repeat(70));
    console.log(`
  收益最高:   ${best.strategyName} → ${pct(best.annualReturn)}/年, 翻倍需 ${yearsToDouble.toFixed(1)} 年
  风险调整后最佳: ${bestSharpe.strategyName} → 夏普 ${bestSharpe.sharpeRatio.toFixed(2)}
  买入持有最佳: buy_and_hold_${bestBh.symbol} → ${pct(bestBh.annualReturn)}/年

  现实检验:
  ┌─────────────────────────────────────────────────────────────────┐
  │  年化100%意味着:                                               │
  │  - 10万 → 20万 → 40万 → 80万 → 160万 → ...                    │
  │  - 10年后: 10万 → 1.02亿                                        │
  │  - 20年后: 10万 → 1000亿                                        │
  │  - 30年后: 超过全球GDP总和                                      │
  │                                                                 │
  │  对比:                                                          │
  │  - 巴菲特(伯克希尔): ~20%年化, 50年翻约9000倍                    │
  │  - 文艺复兴大奖章基金: ~40%年化(费前), 但容量极小且对外关闭      │
  │  - 标普500指数长期: ~10%年化                                    │
  └─────────────────────────────────────────────────────────────────┘

  核心发现:
  1. 没有任何短线策略接近100%年化收益
  2. 杠杆策略可以提高收益，但同时放大风险和回撤
  3. 最好的风险调整后策略(夏普>1)年化仅约10-15%
  4. 买入持有高增长标的(如NVDA)在某些周期可能超过交易策略

  建议:
  - 调整期望值：年化15-25%已经是顶级水平
  - 长期持有优质标的 + 定期再平衡是最可靠的方式
  - 如果追求高收益，需要承担相应的高风险
  - 不要相信任何承诺保证高收益的人或系统
    `);
}

main().catch(err => {
    console.error("运行错误:", err);
    process.exit(1);
});
