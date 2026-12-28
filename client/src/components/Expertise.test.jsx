import { useState } from 'react';
import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExpertisePicker from './Expertise.jsx';

function Harness() {
  const [value, setValue] = useState('');
  return <><ExpertisePicker value={value} onChange={setValue} /><output>{value || 'none'}</output></>;
}

test('one tap picks an expertise, and tapping it again clears it', async () => {
  const user = userEvent.setup();
  render(<Harness />);
  expect(screen.getAllByRole('radio')).toHaveLength(6);
  await user.click(screen.getByRole('radio', { name: /Programmer/ }));
  expect(screen.getByRole('status').textContent).toBe('Programmer');
  await user.click(screen.getByRole('radio', { name: /QA Tester/ }));
  expect(screen.getByRole('status').textContent).toBe('QA Tester');
  await user.click(screen.getByRole('radio', { name: /QA Tester/ }));
  expect(screen.getByRole('status').textContent).toBe('none');
});
