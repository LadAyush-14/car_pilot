import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'http';
import { AuthUserDTO } from '@motorledger/shared';
import { errorHandler } from '../middleware/errorHandler';
import { requireAdmin, stripVehiclePricingForEmployee } from '../middleware/rbac';

const employeeUser: AuthUserDTO = {
  id: 'emp-1',
  userId: 'employee',
  name: 'Amit Verma',
  email: 'employee@motorledger.in',
  phone: '9820044556',
  role: 'Employee',
  accessScope: 'Employee Entry',
  branch: 'Mumbai',
  status: 'Active',
  canApproveSalesReady: false,
};

const adminUser: AuthUserDTO = {
  ...employeeUser,
  id: 'adm-1',
  role: 'Admin',
  accessScope: 'Full Admin',
  canApproveSalesReady: true,
};

test('stripVehiclePricingForEmployee removes all pricing & outgoing payment amounts for Employee', () => {
  const sampleVehicle = {
    id: 'veh-1',
    carNumber: 'MH12AB1234',
    purchasePrice: 650000,
    targetSellingPrice: 750000,
    agentCommission: 15000,
    paidAmount: 400000,
    balanceDue: 250000,
    outgoingPaymentsTotal: 400000,
    outgoingPayments: [{ id: 'p1', stageLabel: 'Advance', amount: 400000 }],
  };

  const empResult = stripVehiclePricingForEmployee(sampleVehicle, 'Employee');
  assert.equal('purchasePrice' in empResult, false);
  assert.equal('targetSellingPrice' in empResult, false);
  assert.equal('agentCommission' in empResult, false);
  assert.equal('paidAmount' in empResult, false);
  assert.equal('balanceDue' in empResult, false);
  assert.equal('outgoingPaymentsTotal' in empResult, false);
  assert.equal('amount' in empResult.outgoingPayments[0], false);
  assert.equal(empResult.carNumber, 'MH12AB1234');

  const admResult = stripVehiclePricingForEmployee(sampleVehicle, 'Admin');
  assert.equal(admResult.purchasePrice, 650000);
  assert.equal(admResult.outgoingPayments[0].amount, 400000);
});

test('requireAdmin blocks Employee with 403 Forbidden and allows Admin with 200', async () => {
  const app = express();
  app.get(
    '/admin-only',
    (req, _res, next) => {
      req.user = req.headers['x-role'] === 'Admin' ? adminUser : employeeUser;
      next();
    },
    requireAdmin,
    (_req, res) => {
      res.json({ ok: true });
    }
  );
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const empRes = await fetch(`${baseUrl}/admin-only`, {
      headers: { 'x-role': 'Employee' },
    });
    assert.equal(empRes.status, 403);

    const admRes = await fetch(`${baseUrl}/admin-only`, {
      headers: { 'x-role': 'Admin' },
    });
    assert.equal(admRes.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
