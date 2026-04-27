#!/usr/bin/env node
/**
 * 量化交易策略研究框架 - 主程序
 *
 * 目标: 研究"当日买入次日卖出"策略的可行性，寻找年化收益100%+的策略
 *
 * 使用方法:
 *   node src/main.js              # 默认运行所有策略
 *   node src/main.js --quick      # 快速模式
 *   node src/main.js --symbols leveraged_etfs  # 只测试杠杆ETF
 *   node src/main.js --optimize   # 运行参数优化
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

const BASE_STRATEGIES = [
    MomentumStrategy,
    MeanReversionStrategy,
    OvernightStrategy,
    GapStrategy,
    ComboStrategy,
];

function parseArgs() {
    const args = process.argv.slice(2);
    const opts = {
        symbols: "all",
        quick: false,
        optimize: false,
        start: CONFIG.startDate,
        end: CONFIG.endDate,
    };

    for (let i = 0; i < args.length; i++) {
        if (args[i] === "--quick") opts.quick = true;
        else if (args[i] === "--optimize") opts.optimize = true;
        else if (args[i] === "--symbols" && args[i + 1]) {
            opts.symbols = args[++i];
        } else if (args[i] === "--start" && args[i + 1]) {
            opts.start = args[++i];
        } else if (args[i] === "--end" && args[i + 1]) {
            opts.end = args[++i];
        }
    }

    return opts;
}

async function main() {
    const opts = parseArgs();

    // 确定标的池
    let symbols;
    if (opts.symbols === "all") {
        symbols = SYMBOLS.all || Object.values(SYMBOLS).flat();
    } else {
        symbols = SYMBOLS[opts.symbols] || SYMBOLS.us_etfs;
    }

    // 快速模式缩短时间
    if (opts.quick) {
        opts.start = "2020-01-01";
        opts.end = "2024-12-31";
    }

    console.log("=".repeat(60));
    console.log("  量化交易策略研究框架");
    console.log("  目标: 寻找年化收益100%+的短线策略");
    console.log("=".repeat(60));
    console.log(`\n标的池: ${opts.symbols} (${symbols.length} 个)`);
    console.log(`回测期: ${opts.start} ~ ${opts.end}`);
    console.log(`初始资金: $${CONFIG.initialCapital.toLocaleString()}`);
    console.log(`佣金: ${(CONFIG.commissionPct * 100).toFixed(1)}%`);
    console.log(`滑点: ${(CONFIG.slippagePct * 100).toFixed(1)}%`);

    // 1. 获取数据
    console.log("\n[1/3] 获取历史数据...");
    const data = await fetchAllData(symbols, opts.start, opts.end);

    if (Object.keys(data).length === 0) {
        console.error("错误: 未能获取到任何数据");
        process.exit(1);
    }

    console.log(`成功获取 ${Object.keys(data).length} 个标的数据`);

    // 2. 参数优化（如果指定）
    if (opts.optimize) {
        console.log("\n[2/3] 参数优化...");
        const optimizer = new ParamOptimizer(data, {
            initialCapital: CONFIG.initialCapital,
            commissionPct: CONFIG.commissionPct,
            slippagePct: CONFIG.slippagePct,
            maxPositionPct: 0.20,
            stopLossPct: 0.08,
            takeProfitPct: 0.15,
        });

        const topParams = await optimizer.optimizeLeverageTrend();

        // 用最优参数运行
        console.log("\n[3/3] 用最优参数运行回测...");
    }

    // 3. 回测所有策略
    const phaseLabel = opts.optimize ? "[4/4]" : "[2/3]";
    console.log(`\n${phaseLabel} 运行策略回测...`);

    const engine = new BacktestEngine({
        initialCapital: CONFIG.initialCapital,
        commissionPct: CONFIG.commissionPct,
        slippagePct: CONFIG.slippagePct,
        maxPositionPct: 0.15,
        stopLossPct: 0.08,
        takeProfitPct: 0.15,
    });

    const results = [];

    // 基础策略
    for (const StrategyClass of BASE_STRATEGIES) {
        const strategy = new StrategyClass();
        console.log(`\n  回测: ${strategy.name} - ${strategy.description}`);

        const result = engine.run(
            data,
            strategy.getSignalFn(),
            strategy.name,
            strategy.getExitFn(),
        );

        results.push(result);
        console.log(`    年化收益: ${(result.annualReturn * 100).toFixed(1)}%`);
        console.log(`    最大回撤: ${(result.maxDrawdown * 100).toFixed(1)}%`);
        console.log(`    夏普比率: ${result.sharpeRatio.toFixed(2)}`);
        console.log(`    交易次数: ${result.totalTrades}`);
    }

    // 杠杆趋势策略（多参数）
    const leverageParams = [
        { maPeriod: 10, rsiLower: 40, rsiUpper: 75 },
        { maPeriod: 20, rsiLower: 45, rsiUpper: 70 },
        { maPeriod: 30, rsiLower: 50, rsiUpper: 70 },
        { maPeriod: 20, rsiLower: 40, rsiUpper: 80 },
    ];

    for (const params of leverageParams) {
        const strategy = new LeverageTrendStrategy(params);
        const label = `${strategy.name}_ma${params.maPeriod}_rsi${params.rsiLower}_${params.rsiUpper}`;
        console.log(`\n  回测: ${label}`);

        const result = engine.run(
            data,
            strategy.getSignalFn(),
            label,
            strategy.getExitFn(),
        );

        results.push(result);
        console.log(`    年化收益: ${(result.annualReturn * 100).toFixed(1)}%`);
        console.log(`    最大回撤: ${(result.maxDrawdown * 100).toFixed(1)}%`);
        console.log(`    夏普比率: ${result.sharpeRatio.toFixed(2)}`);
        console.log(`    交易次数: ${result.totalTrades}`);
    }

    // 动量轮动策略
    const mrStrategy = new MomentumRotationStrategy();
    console.log(`\n  回测: ${mrStrategy.name} - ${mrStrategy.description}`);
    const mrResult = engine.run(
        data,
        mrStrategy.getSignalFn(),
        mrStrategy.name,
        mrStrategy.getExitFn(),
    );
    results.push(mrResult);
    console.log(`    年化收益: ${(mrResult.annualReturn * 100).toFixed(1)}%`);
    console.log(`    最大回撤: ${(mrResult.maxDrawdown * 100).toFixed(1)}%`);
    console.log(`    夏普比率: ${mrResult.sharpeRatio.toFixed(2)}`);
    console.log(`    交易次数: ${mrResult.totalTrades}`);

    // 4. 生成报告
    const reportPhase = opts.optimize ? "[5/5]" : "[3/3]";
    console.log(`\n${reportPhase} 生成分析报告...`);
    generateReport(results, "output");

    // 总结
    console.log("\n" + "=".repeat(60));
    console.log("  结论");
    console.log("=".repeat(60));

    const best = results.reduce((a, b) => a.annualReturn > b.annualReturn ? a : b);
    const bestSharpe = results.reduce((a, b) => a.sharpeRatio > b.sharpeRatio ? a : b);
    const yearsToDouble = best.annualReturn > 0
        ? Math.log(2) / Math.log(1 + best.annualReturn)
        : Infinity;

    console.log(`
  最高年化收益策略: ${best.strategyName} (${(best.annualReturn * 100).toFixed(1)}%/年)
  翻倍时间: ${yearsToDouble.toFixed(1)} 年
  最佳夏普策略:   ${bestSharpe.strategyName} (夏普 ${bestSharpe.sharpeRatio.toFixed(2)})

  现实检验:
  - 巴菲特长期年化约 20%
  - 顶级对冲基金（文艺复兴）年化约 30-40%（费后约 25%）
  - 年化100%+意味着每10年翻1024倍 - 这在现实中几乎不可能持续
  - 杠杆可以放大收益，但同样放大亏损和波动率损耗

  下一步:
  1. 查看 output/ 目录中的详细报告
  2. 用 Excel 打开 trades.csv 分析交易记录
  3. 在不同市场周期（牛/熊/震荡）中验证策略稳定性
  4. 考虑使用期权策略（covered call / protective put）增强收益
    `);
}

main().catch(err => {
    console.error("运行错误:", err);
    process.exit(1);
});
