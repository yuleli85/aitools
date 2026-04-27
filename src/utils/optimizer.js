// 参数优化器 - 遍历参数组合找到最优配置
import { BacktestEngine } from "../backtest/engine.js";
import { LeverageTrendStrategy } from "../strategies/leverageTrend.js";

export class ParamOptimizer {
    constructor(data, baseConfig) {
        this.data = data;
        this.baseConfig = baseConfig;
    }

    async optimizeLeverageTrend() {
        console.log("\n  优化杠杆趋势策略参数...");

        const maPeriods = [10, 20, 30, 50];
        const rsiLowers = [40, 45, 50];
        const rsiUppers = [65, 70, 75, 80];

        const results = [];

        for (const maPeriod of maPeriods) {
            for (const rsiLower of rsiLowers) {
                for (const rsiUpper of rsiUppers) {
                    const strategy = new LeverageTrendStrategy({
                        maPeriod,
                        rsiLower,
                        rsiUpper,
                    });

                    const engine = new BacktestEngine(this.baseConfig);
                    const result = engine.run(
                        this.data,
                        strategy.getSignalFn(),
                        `leverage_ma${maPeriod}_rsi${rsiLower}_${rsiUpper}`,
                        strategy.getExitFn(),
                    );

                    results.push({
                        params: { maPeriod, rsiLower, rsiUpper },
                        annualReturn: result.annualReturn,
                        maxDrawdown: result.maxDrawdown,
                        sharpeRatio: result.sharpeRatio,
                        winRate: result.winRate,
                        totalTrades: result.totalTrades,
                    });
                }
            }
        }

        // 按夏普比率排序
        results.sort((a, b) => b.sharpeRatio - a.sharpeRatio);
        const top5 = results.slice(0, 5);

        console.log("\n  杠杆趋势策略参数优化 Top 5:");
        console.log("  " + "-".repeat(80));
        console.log("  排名 | MA  | RSI范围 | 年化收益 | 最大回撤 | 夏普 | 胜率 | 交易数");
        console.log("  " + "-".repeat(80));
        for (let i = 0; i < Math.min(5, top5.length); i++) {
            const r = top5[i];
            console.log(
                `  ${i + 1}    | MA${String(r.params.maPeriod).padEnd(2)} | ${r.params.rsiLower}-${r.params.rsiUpper}   | ` +
                `${(r.annualReturn * 100).toFixed(1).padStart(5)}% | ${(r.maxDrawdown * 100).toFixed(1).padStart(5)}% | ` +
                `${r.sharpeRatio.toFixed(2).padStart(5)} | ${(r.winRate * 100).toFixed(0).padStart(3)}% | ${r.totalTrades}`
            );
        }

        return top5;
    }
}
