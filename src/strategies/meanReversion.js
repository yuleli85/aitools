// 均值回归策略
export class MeanReversionStrategy {
    get name() { return "mean_reversion"; }
    get description() { return "均值回归：超跌买入，等待反弹"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            if (index < 25) return false;
            const row = data[index];

            // 超卖条件
            if (row.rsi === null || row.rsi > 35) return false;

            // 价格低于20日均线3%以上
            if (!row.ma20 || row.close > row.ma20 * 0.97) return false;

            // 当日收阳线
            if (row.close < row.open) return false;

            return true;
        };
    }

    getExitFn() {
        return (symbol, data, date, index, trade) => {
            const row = data[index];
            const entryDate = new Date(trade.entryDate);
            const currentDate = new Date(date);
            const holding = Math.round((currentDate - entryDate) / 86400000);

            // 价格回到20日均线以上，或持有超过5天
            return (row.ma20 && row.close >= row.ma20) || holding >= 5;
        };
    }
}
