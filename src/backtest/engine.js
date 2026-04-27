// 回测引擎
import { CONFIG } from "../config.js";

export class BacktestEngine {
    constructor(config = {}) {
        this.initialCapital = config.initialCapital || CONFIG.initialCapital;
        this.commissionPct = config.commissionPct ?? CONFIG.commissionPct;
        this.slippagePct = config.slippagePct ?? CONFIG.slippagePct;
        this.maxPositionPct = config.maxPositionPct ?? CONFIG.maxPositionPct;
        this.stopLossPct = config.stopLossPct ?? CONFIG.stopLossPct;
        this.takeProfitPct = config.takeProfitPct ?? CONFIG.takeProfitPct;
    }

    run(data, signalFn, strategyName = "unknown", exitFn = null) {
        let capital = this.initialCapital;
        const positions = new Map(); // symbol -> trade
        const trades = [];
        const equityHistory = [];
        const dailyReturns = [];

        // 获取所有交易日期
        const allDates = new Set();
        for (const symbolData of Object.values(data)) {
            for (const row of symbolData) {
                allDates.add(row.date);
            }
        }
        const dates = [...allDates].sort();

        if (dates.length === 0) {
            return this._emptyResult(strategyName, data);
        }

        // 构建日期索引
        const dateIndex = {};
        for (const symbol of Object.keys(data)) {
            dateIndex[symbol] = {};
            for (let i = 0; i < data[symbol].length; i++) {
                dateIndex[symbol][data[symbol][i].date] = i;
            }
        }

        let prevCapital = capital;

        for (let i = 1; i < dates.length; i++) {
            const currentDate = dates[i];

            // 检查现有持仓
            const toClose = [];
            for (const [symbol, trade] of positions) {
                const symData = data[symbol];
                const idx = dateIndex[symbol][currentDate];
                if (idx === undefined) continue;

                const row = symData[idx];
                const currentPrice = row.close;
                const pnlPct = (currentPrice - trade.entryPrice) / trade.entryPrice;

                let shouldExit = false;
                let exitReason = "strategy_exit";

                if (pnlPct <= -this.stopLossPct) {
                    shouldExit = true;
                    exitReason = "stop_loss";
                } else if (pnlPct >= this.takeProfitPct) {
                    shouldExit = true;
                    exitReason = "take_profit";
                } else if (exitFn && exitFn(symbol, symData, currentDate, idx, trade)) {
                    shouldExit = true;
                }

                if (shouldExit) {
                    const exitPrice = currentPrice * (1 - this.slippagePct);
                    const commission = trade.shares * exitPrice * this.commissionPct;
                    const pnl = (exitPrice - trade.entryPrice) * trade.shares - commission;

                    capital += trade.shares * exitPrice - commission;

                    const entryDate = new Date(trade.entryDate);
                    const exitDate = new Date(currentDate);
                    const holdingDays = Math.max(1, Math.round((exitDate - entryDate) / 86400000));

                    trades.push({
                        ...trade,
                        exitDate: currentDate,
                        exitPrice,
                        pnl,
                        pnlPct: pnl / (trade.entryPrice * trade.shares),
                        holdingDays,
                        exitReason,
                    });

                    toClose.push(symbol);
                }
            }

            for (const s of toClose) {
                positions.delete(s);
            }

            // 计算总权益
            let currentEquity = capital;
            for (const [symbol, trade] of positions) {
                const idx = dateIndex[symbol][currentDate];
                if (idx !== undefined) {
                    currentEquity += trade.shares * data[symbol][idx].close;
                }
            }

            equityHistory.push({ date: currentDate, equity: currentEquity });
            const ret = prevCapital > 0 ? (currentEquity - prevCapital) / prevCapital : 0;
            dailyReturns.push(ret);
            prevCapital = currentEquity;

            // 买入信号
            const availableCapital = capital * this.maxPositionPct;

            if (positions.size < 10 && availableCapital > 100) {
                for (const symbol of Object.keys(data)) {
                    if (positions.has(symbol)) continue;

                    const symData = data[symbol];
                    const idx = dateIndex[symbol][currentDate];
                    if (idx === undefined) continue;

                    if (signalFn(symbol, symData, currentDate, idx)) {
                        const row = symData[idx];
                        const entryPrice = row.close * (1 + this.slippagePct);
                        const commission = availableCapital * this.commissionPct;
                        const investment = availableCapital - commission;
                        const shares = Math.floor(investment / entryPrice);

                        if (shares > 0) {
                            capital -= shares * entryPrice + commission;
                            positions.set(symbol, {
                                entryDate: currentDate,
                                exitDate: null,
                                symbol,
                                entryPrice,
                                exitPrice: 0,
                                shares,
                                pnl: 0,
                                pnlPct: 0,
                                holdingDays: 0,
                                entryReason: "signal",
                            });
                        }
                    }
                }
            }
        }

        // 强制平仓
        const finalDate = dates[dates.length - 1];
        for (const [symbol, trade] of positions) {
            const symData = data[symbol];
            const idx = dateIndex[symbol][finalDate];
            if (idx !== undefined) {
                const exitPrice = symData[idx].close;
                const commission = trade.shares * exitPrice * this.commissionPct;
                const pnl = (exitPrice - trade.entryPrice) * trade.shares - commission;
                capital += trade.shares * exitPrice - commission;

                trades.push({
                    ...trade,
                    exitDate: finalDate,
                    exitPrice,
                    pnl,
                    pnlPct: pnl / (trade.entryPrice * trade.shares),
                    holdingDays: 1,
                    exitReason: "end_of_backtest",
                });
            }
        }

        // 计算结果
        const totalReturn = (capital - this.initialCapital) / this.initialCapital;
        const nYears = (new Date(dates[dates.length - 1]) - new Date(dates[0])) / (365.25 * 86400000);
        const annualReturn = nYears > 0 ? (1 + totalReturn) ** (1 / nYears) - 1 : 0;

        const equities = equityHistory.map(e => e.equity);
        const eqDates = equityHistory.map(e => e.date);

        // 最大回撤
        let maxDrawdown = 0;
        let peak = equities[0] || 0;
        for (const eq of equities) {
            if (eq > peak) peak = eq;
            const dd = (eq - peak) / peak;
            if (dd < maxDrawdown) maxDrawdown = dd;
        }

        // 夏普比率
        const meanReturn = dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length;
        const stdReturn = Math.sqrt(
            dailyReturns.reduce((sum, r) => sum + (r - meanReturn) ** 2, 0) / dailyReturns.length
        );
        const sharpe = stdReturn > 0 ? (meanReturn / stdReturn) * Math.sqrt(252) : 0;

        // 索提诺比率
        const downsideReturns = dailyReturns.filter(r => r < 0);
        const downsideStd = downsideReturns.length > 0
            ? Math.sqrt(downsideReturns.reduce((s, r) => s + r * r, 0) / downsideReturns.length)
            : 0;
        const sortino = downsideStd > 0 ? (meanReturn / downsideStd) * Math.sqrt(252) : 0;

        // 卡尔马比率
        const calmar = maxDrawdown !== 0 ? annualReturn / Math.abs(maxDrawdown) : 0;

        // 胜率和盈亏比
        const winning = trades.filter(t => t.pnl > 0);
        const winRate = trades.length > 0 ? winning.length / trades.length : 0;
        const grossProfit = winning.reduce((s, t) => s + t.pnl, 0);
        const grossLoss = Math.abs(trades.filter(t => t.pnl < 0).reduce((s, t) => s + t.pnl, 0));
        const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

        const avgHolding = trades.length > 0
            ? trades.reduce((s, t) => s + t.holdingDays, 0) / trades.length
            : 0;

        return {
            strategyName,
            symbols: Object.keys(data),
            startDate: dates[0],
            endDate: dates[dates.length - 1],
            initialCapital: this.initialCapital,
            finalCapital: capital,
            totalReturn,
            annualReturn,
            maxDrawdown,
            sharpeRatio: sharpe,
            sortinoRatio: sortino,
            calmarRatio: calmar,
            winRate,
            profitFactor,
            totalTrades: trades.length,
            avgHoldingDays: avgHolding,
            trades,
            equityHistory: equityHistory,
            dailyReturns,
        };
    }

    _emptyResult(strategyName, data) {
        return {
            strategyName,
            symbols: Object.keys(data),
            startDate: "", endDate: "",
            initialCapital: this.initialCapital,
            finalCapital: this.initialCapital,
            totalReturn: 0, annualReturn: 0, maxDrawdown: 0,
            sharpeRatio: 0, sortinoRatio: 0, calmarRatio: 0,
            winRate: 0, profitFactor: 0, totalTrades: 0,
            avgHoldingDays: 0, trades: [],
            equityHistory: [], dailyReturns: [],
        };
    }
}
