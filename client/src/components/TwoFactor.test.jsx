import { expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TwoFactor from './TwoFactor.jsx';
import { fakeServer } from '../test/helpers.jsx';

const setup = { twoFactor: 'setup', ticket: 'tk', secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', url: 'otpauth://totp/Capstep:boss%40gmail.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Capstep' };

test('setup: shows the key, sends the code, then shows backup codes until they are saved', async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  const calls = fakeServer({ 'POST /auth/2fa': () => [200, { user: { id: '1', name: 'Boss' }, backupCodes: ['AAAA-BBBB', 'CCCC-DDDD'], backupLeft: 2 }] });
  render(<TwoFactor step={setup} onDone={onDone} onCancel={() => {}} />);
  expect(screen.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeTruthy();
  const send = screen.getByRole('button', { name: 'Turn on and log in' });
  expect(send.disabled).toBe(true);
  await user.type(screen.getByLabelText('6-digit code'), '123456');
  await user.click(send);
  expect(calls[0].body).toEqual({ ticket: 'tk', code: '123456' });
  expect(await screen.findByText('AAAA-BBBB')).toBeTruthy();
  const go = screen.getByRole('button', { name: 'Continue' });
  expect(go.disabled).toBe(true);
  await user.click(screen.getByRole('checkbox', { name: 'I saved my backup codes.' }));
  await user.click(go);
  expect(onDone).toHaveBeenCalledWith({ id: '1', name: 'Boss' });
});

test('verify: a wrong code shows the reason and keeps the person on the step', async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  fakeServer({ 'POST /auth/2fa': () => [400, { error: 'That code is not correct.', fields: { code: 'That code is not correct.' } }] });
  render(<TwoFactor step={{ twoFactor: 'verify', ticket: 'tk' }} onDone={onDone} onCancel={() => {}} />);
  await user.type(screen.getByLabelText('Code'), '000000');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByText('That code is not correct.')).toBeTruthy();
  expect(onDone).not.toHaveBeenCalled();
});
