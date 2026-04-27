// 动量轮动策略 - 选择最强标的集中投资
// 核心思路：定期选择动量最强的标的集中持仓
export class MomentumRotationStrategy {
    get name() { return "momentum_rotation"; }
    get description() { return "动量轮动：集中投资动量最强的标的"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            if (index < 20) return false;
            const row = data[index];

            // 价格在多条均线上方
            if (!row.ma5 || !row.ma10 || !row.ma20) return false;
            if (row.close <= row.ma5) return false;
            if (row.ma5 <= row.ma10) return false;

            // RSI强势
            if (row.rsi === null || row.rsi < 55 || row.rsi > 80) return false;

            // 波动率不能太高
            if (row.volatility20 !== null && row.volatility20 > 0.50) return false;

            return true;
        };
    }

    getExitFn() {
        return (symbol, data, date, index, trade) => {
            const row = data[index];

            // 价格跌破10日均线
            if (row.ma10 && row.close < row.ma10) return true;

            // RSI过热（超买预警）
            if (row.rsi !== null && row.rsi > 80) return true;

            return false;
        };
    }
}
