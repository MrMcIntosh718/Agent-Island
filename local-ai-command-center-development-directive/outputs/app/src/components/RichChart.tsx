import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import type { Block } from '../../shared/contracts';

const colors = ['#438ceb', '#edc16b', '#8caee0', '#f3db9e'];

export default function RichChart({ block: b }: { block: Extract<Block, { type: 'chart' }> }) {
  const C = b.kind === 'bar' ? BarChart : LineChart;
  return (
    <div className="rich-card">
      <b>{b.title}</b>
      <div style={{ height: 240, minWidth: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <C data={b.data}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
            <XAxis dataKey={b.x} />
            <YAxis />
            <Tooltip />
            {b.series.map((s, i) =>
              b.kind === 'bar' ? (
                <Bar key={s} dataKey={s} fill={colors[i % colors.length]} />
              ) : (
                <Line key={s} dataKey={s} stroke={colors[i % colors.length]} dot={false} />
              ),
            )}
          </C>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
