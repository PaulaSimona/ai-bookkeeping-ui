// t2/TableShell — J1c-3a review follow-up F-R12 (AM-446 ruling 3): without
// `minWidth` the markup is exactly the one before J1c-3a (the outer div holds
// the header row directly); the inner wrapper exists only with `minWidth`.
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TableRow, TableShell, type T2Column } from './TableShell';

const COLUMNS: T2Column[] = [{ label: 'Name' }, { label: 'Amount', align: 'right' }];

describe('TableShell', () => {
  it('without minWidth: one outer div (overflow-hidden) whose first child is the header row', () => {
    const { container } = render(
      <TableShell columns={COLUMNS}>
        <TableRow columns={COLUMNS} cells={['Lumber', '$1.00']} />
      </TableShell>,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toBe('overflow-hidden');
    expect(outer.children).toHaveLength(2);
    expect((outer.children[0] as HTMLElement).className).toContain('grid');
    expect(outer.children[0].textContent).toBe('NameAmount');
    expect(outer.children[1].textContent).toBe('Lumber$1.00');
    expect(outer.querySelector('[style*="min-width"]')).toBeNull();
  });

  it('with minWidth: a sideways scroller holding one wrapper of that width', () => {
    const { container } = render(
      <TableShell columns={COLUMNS} minWidth="34rem" isEmpty empty="Nothing yet." />,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toBe('overflow-x-auto');
    expect(outer.children).toHaveLength(1);
    const inner = outer.children[0] as HTMLElement;
    expect(inner.style.minWidth).toBe('34rem');
    expect(inner.children).toHaveLength(2);
    expect(inner.children[1].textContent).toBe('Nothing yet.');
  });
});
