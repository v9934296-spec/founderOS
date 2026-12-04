import type { InputHTMLAttributes, ReactNode } from 'react';

export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2>{action}</div>{children}</section>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Status({ value }: { value: string }) {
  return <span className="status" data-status={value}>{value.replaceAll('_', ' ')}</span>;
}

export function Table({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label}><thead><tr>{columns.map((col) => <th key={col} scope="col">{col}</th>)}</tr></thead>
    <tbody>{children}</tbody></table>
  </div>;
}

export function Field({ label, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label>{label}<input {...input} /></label>;
}

export function Select({ label, name, values, defaultValue }: {
  label: string; name: string; values: readonly string[]; defaultValue: string;
}) {
  return <label>{label}<select name={name} defaultValue={defaultValue}>
    {values.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
  </select></label>;
}
