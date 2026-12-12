const { mrVisitSchema } = require('../validation/schemas');

describe('MR visit validation keeps the fields the model stores', () => {
  it('carries an order through to the parsed payload', () => {
    const parsed = mrVisitSchema.parse({ doctorName: 'Dr. Rao', orderTaken: true, orderAmount: 1250.5 });
    expect(parsed.orderTaken).toBe(true);
    expect(parsed.orderAmount).toBe(1250.5);
  });

  it('defaults an unrecorded order to none', () => {
    const parsed = mrVisitSchema.parse({ doctorName: 'Dr. Rao' });
    expect(parsed.orderTaken).toBe(false);
    expect(parsed.orderAmount).toBe(0);
  });

  it('accepts the Doctor reference model the model enum allows', () => {
    const parsed = mrVisitSchema.parse({ doctorName: 'Dr. Rao', doctorRefModel: 'Doctor' });
    expect(parsed.doctorRefModel).toBe('Doctor');
  });

  it('rejects a negative order value', () => {
    expect(() => mrVisitSchema.parse({ doctorName: 'Dr. Rao', orderAmount: -1 })).toThrow();
  });
});
