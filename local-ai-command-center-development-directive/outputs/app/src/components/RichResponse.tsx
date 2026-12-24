import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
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
import { CheckCircle2, Circle, ShieldCheck } from 'lucide-react';
import { parseRich, type Block } from '../../shared/contracts';
import { Button } from './ui/button';
import { createContext, useContext, useState, isValidElement, type ReactNode } from 'react';
type Interaction = {
  values: Record<string, boolean>;
  onChange?: (key: string, index: number, checked: boolean) => void;
};
const InteractionContext = createContext<Interaction>({ values: {} });
function CodeView({ code, language, title }: { code: string; language?: string; title?: string }) {
  const [copied, setCopied] = useState(false),
    [error, setError] = useState('');
  return (
    <div className="code-view">
      <div>
        <span>{title ?? language ?? 'Code'}</span>
        <Button
          onClick={() => {
            void navigator.clipboard
              .writeText(code)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => setError('Clipboard permission unavailable'));
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
      {error && <small>{error}</small>}
    </div>
  );
}
const colors = ['#438ceb', '#edc16b', '#8caee0', '#f3db9e'];
export function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a
              href={href && /^https?:\/\//i.test(href) ? href : undefined}
              target="_blank"
              rel="noopener noreferrer"
            >
              {children}
            </a>
          ),
          img: ({ alt }) => <span>[Image: {alt}]</span>,
          pre: ({ children }) => {
            const code = isValidElement<{ children: ReactNode; className?: string }>(children)
              ? children.props
              : null;
            return (
              <CodeView
                code={code ? String(code.children) : String(children)}
                language={code?.className?.replace('language-', '')}
              />
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
function RichBlock({
  block: b,
  onApproval,
  blockKey,
}: {
  block: Block;
  onApproval?: (id: string) => void;
  blockKey: string;
}) {
  const interaction = useContext(InteractionContext);
  switch (b.type) {
    case 'markdown':
      return <Markdown text={b.text} />;
    case 'metric':
      return (
        <div className="rich-card">
          <small>{b.title}</small>
          <strong className="metric-value">
            {b.value} <small>{b.unit}</small>
          </strong>
          <small>
            {b.source} · {new Date(b.timestamp).toLocaleString()}
          </small>
        </div>
      );
    case 'status':
      return (
        <div className="rich-card">
          <span className={`status-dot ${b.status}`} />
          <b>{b.title}</b> · {b.status}
          <p>{b.detail}</p>
        </div>
      );
    case 'progress':
      return (
        <div className="rich-card">
          <b>{b.title}</b>
          <span className="tag">{b.status}</span>
          <p>
            {b.completed}
            {b.total ? ` / ${b.total}` : ' completed'}
          </p>
          {b.total && <progress max={b.total} value={Math.min(b.completed, b.total)} />}
        </div>
      );
    case 'table':
      return (
        <div className="rich-card overflow">
          <b>{b.title}</b>
          <table>
            <thead>
              <tr>
                {b.columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {b.columns.map((c) => (
                    <td key={c}>{String(r[c] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'checklist':
      return (
        <div className="rich-card">
          <b>{b.title}</b>
          {b.items.map((item, i) => {
            const checked = interaction.values[`${blockKey}:${i}`] ?? item.checked;
            return (
              <label className="check-item" key={i}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!interaction.onChange}
                  onChange={(e) => interaction.onChange?.(blockKey, i, e.target.checked)}
                />
                {item.label}
              </label>
            );
          })}
        </div>
      );
    case 'approval':
      return (
        <div className="rich-card">
          <ShieldCheck size={20} />
          <b>{b.title}</b>
          <p>Review the backend approval record before deciding.</p>
          <Button disabled={!onApproval} onClick={() => onApproval?.(b.approvalId)}>
            Review request
          </Button>
        </div>
      );
    case 'section':
      return (
        <details className="rich-card">
          <summary>{b.title}</summary>
          {b.blocks.map((block, i) => (
            <RichBlock
              key={i}
              block={block}
              blockKey={`${blockKey}.${i}`}
              onApproval={onApproval}
            />
          ))}
        </details>
      );
    case 'code':
      return <CodeView code={b.code} title={b.title} language={b.language} />;
    case 'file-change':
      return (
        <div className="rich-card">
          <b>Proposed file change · preview only</b>
          <p>
            <code>{b.path}</code>
          </p>
          <p>{b.reason}</p>
          <div className="change-grid">
            <div>
              <small>Before</small>
              <pre>{b.before}</pre>
            </div>
            <div>
              <small>After</small>
              <pre>{b.after}</pre>
            </div>
          </div>
        </div>
      );
    case 'handoff':
      return (
        <div className="rich-card">
          <b>{b.title}</b>
          <Markdown text={b.summary} />
          {(
            [
              ['Completed', b.completed],
              ['Pending', b.pending],
              ['Blockers', b.blockers],
            ] as const
          ).map(([title, items]) => (
            <details key={title}>
              <summary>
                {title} ({items.length})
              </summary>
              <ul>
                {items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      );
    case 'timeline':
      return (
        <div className="rich-card">
          <b>{b.title}</b>
          <small>
            Model-supplied timeline. The Activity tab contains backend execution records.
          </small>
          {b.events.map((e, i) => (
            <div className="event" key={i}>
              <div>
                <b>
                  {e.agent} · {e.event}
                </b>
                <p>{e.detail}</p>
                <small>
                  {e.timestamp} · {e.source}
                </small>
              </div>
            </div>
          ))}
        </div>
      );
    case 'diagnostic':
      return (
        <div className={`rich-card diagnostic ${b.severity}`}>
          <b>{b.title}</b>
          <p>{b.message}</p>
          {b.details && (
            <details>
              <summary>Diagnostic details</summary>
              <pre>{b.details}</pre>
            </details>
          )}
        </div>
      );
    case 'workflow':
      return (
        <div className="rich-card overflow">
          <b>{b.title}</b>
          <svg
            role="img"
            aria-label={b.title}
            width={Math.max(300, b.nodes.length * 150)}
            height="150"
          >
            <defs>
              <marker id="arrow" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
                <path d="M0,0 L6,3 L0,6" fill="currentColor" />
              </marker>
            </defs>
            {b.edges.map((e, i) => {
              const a = b.nodes.findIndex((n) => n.id === e.from),
                c = b.nodes.findIndex((n) => n.id === e.to);
              return a >= 0 && c >= 0 ? (
                <line
                  key={i}
                  x1={a * 150 + 130}
                  x2={c * 150 + 10}
                  y1="60"
                  y2="60"
                  stroke="currentColor"
                  markerEnd="url(#arrow)"
                />
              ) : null;
            })}
            {b.nodes.map((n, i) => (
              <g key={n.id} transform={`translate(${i * 150 + 10},30)`}>
                <rect width="120" height="65" rx="10" fill="var(--panel)" stroke="var(--accent)" />
                <text x="60" y="25" textAnchor="middle" fill="currentColor" fontSize="11">
                  {n.label.slice(0, 18)}
                </text>
                <text x="60" y="45" textAnchor="middle" fill="var(--muted)" fontSize="10">
                  {n.status}
                </text>
              </g>
            ))}
          </svg>
        </div>
      );
    case 'chart': {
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
                    <Bar key={s} dataKey={s} fill={colors[i % 4]} />
                  ) : (
                    <Line key={s} dataKey={s} stroke={colors[i % 4]} dot={false} />
                  ),
                )}
              </C>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }
  }
}
export function RichResponse({
  content,
  onApproval,
  values = {},
  onChecklist,
}: {
  content: string;
  onApproval?: (id: string) => void;
  values?: Record<string, boolean>;
  onChecklist?: Interaction['onChange'];
}) {
  const rich = parseRich(content);
  return rich ? (
    <InteractionContext.Provider value={{ values, onChange: onChecklist }}>
      <div className="rich-response">
        {rich.blocks.map((b, i) => (
          <RichBlock key={i} block={b} blockKey={String(i)} onApproval={onApproval} />
        ))}
      </div>
    </InteractionContext.Provider>
  ) : (
    <Markdown text={content} />
  );
}
