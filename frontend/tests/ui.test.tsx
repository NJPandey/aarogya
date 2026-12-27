import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Package } from 'lucide-react';
import {
  Banner,
  Drawer,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Segmented,
  StatCard,
  StatusBadge,
  Toggle,
} from '@/components/ui';

describe('shared UI primitives', () => {
  it('Toggles an accessible switch and ignores clicks while disabled', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Toggle checked={false} onChange={onChange} label="Hide completed" />,
    );
    const toggle = screen.getByRole('switch', { name: 'Hide completed' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);

    onChange.mockClear();
    rerender(<Toggle checked onChange={onChange} ariaLabel="Locked action" disabled />);
    const disabled = screen.getByRole('switch', { name: 'Locked action' });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(disabled);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Segmented changes the pressed option and exposes counts', () => {
    const onChange = vi.fn();
    render(
      <Segmented
        ariaLabel="Lab status"
        value="to_collect"
        onChange={onChange}
        options={[
          { value: 'to_collect', label: 'To collect', count: 4 },
          { value: 'in_lab', label: 'In lab', count: 1 },
          { value: 'completed', label: 'Completed', count: 9 },
        ]}
      />,
    );
    expect(screen.getByRole('group', { name: 'Lab status' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /To collect/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /In lab/ }));
    expect(onChange).toHaveBeenCalledWith('in_lab');
  });

  it('StatusBadge maps raw workspace/API states into calm human labels', () => {
    const { rerender } = render(<StatusBadge status="checked_in" />);
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    rerender(<StatusBadge status="in_consult" dot={false} />);
    expect(screen.getByText('In consult')).toBeInTheDocument();
    rerender(<StatusBadge status="some_new_state" />);
    expect(screen.getByText('some new state')).toBeInTheDocument();
  });

  it('Modal is a labelled dialog, locks scroll, and closes on Escape / close button', () => {
    const onClose = vi.fn();
    const { container, rerender } = render(
      <Modal open onClose={onClose} title="Review & finalize" eyebrow="Before you sign off">
        <p>Check the record.</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Review & finalize' })).toBeInTheDocument();
    expect(screen.getByText('Before you sign off')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    const overlay = container.querySelector('.modal-overlay') as HTMLElement;
    fireEvent.mouseDown(overlay);
    expect(onClose).toHaveBeenCalledTimes(3);

    rerender(
      <Modal open={false} onClose={onClose} title="Review & finalize">
        <p>Check the record.</p>
      </Modal>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('Drawer closes via the panel close button and Escape', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Fatima Begum" eyebrow="Prescription">
        <p>Dispense drawer</p>
      </Drawer>,
    );
    expect(screen.getByRole('dialog', { name: 'Fatima Begum' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Empty and error states render the next action', () => {
    const onRetry = vi.fn();
    render(
      <>
        <EmptyState icon={Package} title="No medicines match" body="Try another search." />
        <ErrorState message="The server is unreachable." onRetry={onRetry} />
      </>,
    );
    expect(screen.getByRole('heading', { name: 'No medicines match' })).toBeInTheDocument();
    expect(screen.getByText('Try another search.')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The server is unreachable.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('Banner maps danger to alert and info to a non-alert note', () => {
    const { rerender } = render(<Banner tone="danger" title="We couldn’t register this patient">Phone already exists.</Banner>);
    expect(screen.getByRole('alert')).toHaveTextContent('Phone already exists.');
    rerender(<Banner tone="info" title="Draft saved" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Draft saved')).toBeInTheDocument();
  });

  it('PageHeader, StatCard and LoadingBlock expose semantic content', () => {
    render(
      <>
        <PageHeader eyebrow="Patients" title="People in your care." subtitle="One clinical story." />
        <StatCard label="Patients today" value={7} hint="1 completed" />
        <LoadingBlock label="Loading the OPD…" />
      </>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'People in your care.' })).toBeInTheDocument();
    expect(screen.getByText('Patients today')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading the OPD…');
  });
});
