// 组合策略 - 多信号共振
export class ComboStrategy {
    get name() { return "combo"; }
    get description() { return "组合策略：多信号共振入场"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            if (index < 25) return false;
            const row = data[index];

            // 条件1: 动量 - 价格站上5日线
            const condMomentum = row.ma5 && row.ma10 && row.close > row.ma5 && row.ma5 > row.ma10;

            // 条件2: RSI从超卖回升
            let condOversold = false;
            if (index >= 5) {
                const pastRsi = data[index - 3].rsi;
                if (pastRsi !== null && pastRsi < 35 && row.rsi !== null && row.rsi > 40) {
                    condOversold = true;
                }
            }

            // 条件3: 缩量上涨
            let condLowVolRise = false;
            if (index >= 10 && row.volume > 0) {
                const recentVols = data.slice(Math.max(0, index - 20), index).map(d => d.volume);
                const avgVol = recentVols.reduce((a, b) => a + b, 0) / recentVols.length;
                if (row.close > row.open && row.volume < avgVol * 0.7) {
                    condLowVolRise = true;
                }
            }

            // 条件4: 均线支撑反弹
            let condSupport = false;
            if (row.ma20 && row.ma20 > 0) {
                const distToMa20 = (row.close - row.ma20) / row.ma20;
                if (distToMa20 > -0.03 && distToMa20 < 0.01 && row.close > row.open) {
                    condSupport = true;
                }
            }

            const score = [condMomentum, condOversold, condLowVolRise, condSupport].filter(Boolean).length;

            // 至少满足2个条件 + 当日收阳
            return score >= 2 && row.close > row.open;
        };
    }

    getExitFn() {
        return (symbol, data, date, index, trade) => {
            const row = data[index];
            const entryDate = new Date(trade.entryDate);
            const currentDate = new Date(date);
            const holding = Math.round((currentDate - entryDate) / 86400000);
            const pnl = (row.close - trade.entryPrice) / trade.entryPrice;

            // 跌破5日线 + 盈利时平仓
            if (row.ma5 && row.close < row.ma5 && pnl > 0) return true;

            // 持有超过7天
            return holding >= 7;
        };
    }
}
