import { useState } from 'react';
import MyGPTLogo from './MyGPTLogo';
import { api } from '../services/api.js';

const PAYMENT_METHODS = [
  { id: 'upi', label: 'UPI / QR', icon: 'bi-qr-code-scan', sub: 'GPay, PhonePe, Paytm' },
  { id: 'card', label: 'Card', icon: 'bi-credit-card', sub: 'Visa, Mastercard, RuPay' },
  { id: 'netbanking', label: 'Netbanking', icon: 'bi-bank', sub: 'All Indian banks' },
  { id: 'wallet', label: 'Wallet', icon: 'bi-wallet2', sub: 'PhonePe, Amazon Pay' },
  { id: 'paylater', label: 'EMI / Pay Later', icon: 'bi-calendar2-check', sub: 'Simpl, LazyPay, FlexiPay' },
];

const UPI_APPS = ['GPay', 'PhonePe', 'Paytm', 'BHIM'];
const BANKS = ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra'];
const WALLETS = ['Amazon Pay', 'PhonePe Wallet', 'Paytm Wallet', 'Mobikwik'];
const PAYLATER_PROVIDERS = ['Simpl', 'LazyPay', 'ICICI PayLater', 'HDFC FlexiPay'];

function formatCardInput(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function computePlanPrice(plan, billingCycle, currency) {
  const baseInr =
    typeof plan.price_inr === 'number'
      ? plan.price_inr
      : Number(String(plan.inrPrice || '0').replace(/[^\d]/g, '')) || 0;
  const baseUsd =
    typeof plan.price_usd === 'number'
      ? plan.price_usd
      : Number(String(plan.price || '0').replace(/[^\d.]/g, '')) || 0;
  const discountPct = Number(plan.annual_discount_pct || 20);
  const factor = billingCycle === 'annual' ? 12 * (1 - discountPct / 100) : 1;
  const inr = Math.round(baseInr * factor);
  const usd = Math.round(baseUsd * factor);
  const inrText = `₹${inr.toLocaleString('en-IN')}`;
  const usdText = `$${usd.toLocaleString('en-US')}`;
  return {
    display: currency === 'INR' ? inrText : usdText,
    alternate: currency === 'INR' ? usdText : inrText,
  };
}

function loadRazorpaySdk() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-razorpay-sdk="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpaySdk = '1';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function downloadReceiptTxt(receipt) {
  if (!receipt) return;
  const lines = [
    'MyGPT Payment Receipt',
    '---------------------',
    `Receipt No: ${receipt.receiptNo || 'N/A'}`,
    `Payment ID: ${receipt.paymentId}`,
    `Order ID:   ${receipt.orderId || 'N/A'}`,
    `Plan:       ${receipt.planName} (${receipt.billingCycle === 'annual' ? 'Annual' : 'Monthly'})`,
    `Method:     ${receipt.method}`,
    `Amount:     ${receipt.amount}`,
    `Date:       ${receipt.date}`,
    '',
    'Thank you for upgrading to MyGPT!',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mygpt-receipt-${receipt.paymentId}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function RazorpayCheckoutModal({
  plan,
  billingCycle = 'monthly',
  user,
  isAuthenticated = false,
  onSuccess,
  onClose,
}) {
  const [method, setMethod] = useState('upi');
  const [currency, setCurrency] = useState('INR');
  const [phone, setPhone] = useState('+91 98765 43210');
  const [upiApp, setUpiApp] = useState('GPay');
  const [upiId, setUpiId] = useState('member@okaxis');

  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvv, setCardCvv] = useState('424');
  const [cardName, setCardName] = useState(user?.name || 'MyGPT Member');

  const [selectedBank, setSelectedBank] = useState(BANKS[0]);
  const [selectedWallet, setSelectedWallet] = useState(WALLETS[0]);
  const [selectedPayLater, setSelectedPayLater] = useState(PAYLATER_PROVIDERS[0]);

  const [stage, setStage] = useState('checkout');
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [copiedId, setCopiedId] = useState(false);

  if (!plan) return null;

  const { display: displayAmount, alternate: alternateAmount } = computePlanPrice(
    plan,
    billingCycle,
    currency
  );

  const validateFields = () => {
    if (!phone.trim() || phone.replace(/\D/g, '').length < 10) {
      return 'Enter a valid 10-digit contact number.';
    }
    if (method === 'upi' && !upiId.includes('@')) {
      return 'Enter a valid UPI ID (e.g. name@okaxis).';
    }
    if (method === 'card') {
      if (cardNumber.replace(/\s/g, '').length < 16) {
        return 'Enter a valid 16-digit card number.';
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry)) {
        return 'Enter card expiry as MM/YY.';
      }
      if (cardCvv.length < 3) {
        return 'Enter a valid 3-digit CVV.';
      }
    }
    return '';
  };

  const getMethodSummary = () => {
    if (method === 'upi') return `UPI (${upiApp} · ${upiId})`;
    if (method === 'card') return `Card ending •••• ${cardNumber.slice(-4)}`;
    if (method === 'netbanking') return `Netbanking (${selectedBank})`;
    if (method === 'paylater') return `Pay Later (${selectedPayLater})`;
    return `Wallet (${selectedWallet})`;
  };

  const handleCopyPaymentId = async () => {
    if (!receipt?.paymentId) return;
    try {
      await navigator.clipboard.writeText(receipt.paymentId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePay = async (e) => {
    e.preventDefault();
    const err = validateFields();
    if (err) {
      setErrorMsg(err);
      return;
    }
    if (!isAuthenticated) {
      setErrorMsg('Please log in first to complete a verified plan upgrade.');
      return;
    }
    setErrorMsg('');
    setStage('processing');

    const methodSummary = getMethodSummary();

    try {
      const order = await api.payments.createOrder({
        planId: plan.id,
        billingCycle,
      });

      if (!order.testMode && order.keyId) {
        const sdkLoaded = await loadRazorpaySdk();
        if (!sdkLoaded || !window.Razorpay) {
          setErrorMsg('Could not load Razorpay Checkout SDK. Check your connection.');
          setStage('failed');
          return;
        }
        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.order?.amount_paise,
          currency: order.order?.currency || 'INR',
          name: 'MyGPT Subscriptions',
          description: `${plan.name} Plan (${billingCycle === 'annual' ? 'Annual' : 'Monthly'})`,
          order_id: order.orderId,
          prefill: {
            name: user?.name || '',
            email: user?.email || '',
            contact: phone,
          },
          theme: { color: '#10a37f' },
          handler: async (resp) => {
            try {
              const verified = await api.payments.verify({
                orderId: resp.razorpay_order_id || order.orderId,
                paymentId: resp.razorpay_payment_id,
                signature: resp.razorpay_signature,
                method: methodSummary,
              });
              setReceipt(verified.receipt);
              setStage('success');
              onSuccess(verified.user?.plan || plan.id, verified.receipt);
            } catch (verifyErr) {
              setErrorMsg(verifyErr?.message || 'Live payment signature verification failed.');
              setStage('failed');
            }
          },
          modal: {
            ondismiss: () => {
              setStage('checkout');
            },
          },
        });
        rzp.open();
        return;
      }

      if (!order.testPaymentId || !order.testSignature) {
        setErrorMsg('Payment order did not include verification tokens.');
        setStage('failed');
        return;
      }

      const verified = await api.payments.verify({
        orderId: order.orderId,
        paymentId: order.testPaymentId,
        signature: order.testSignature,
        method: methodSummary,
      });
      setReceipt(verified.receipt);
      setStage('success');
      onSuccess(verified.user?.plan || plan.id, verified.receipt);
    } catch (payErr) {
      setErrorMsg(payErr?.message || 'Payment verification failed. Please retry.');
      setStage('failed');
    }
  };

  return (
    <div
      className="composer-modal-backdrop rzp-backdrop"
      onClick={() => {
        if (stage !== 'processing') onClose();
      }}
    >
      <div
        className="rzp-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Razorpay checkout for ${plan.name} plan`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rzp-header">
          <div className="rzp-merchant">
            <div className="rzp-merchant-logo">
              <MyGPTLogo size={24} />
            </div>
            <div>
              <div className="rzp-merchant-name">
                MyGPT Subscriptions
                <span className="rzp-test-badge">RAZORPAY</span>
              </div>
              <div className="rzp-plan-line">
                {plan.name} Plan · {billingCycle === 'annual' ? 'Annual Billing (Save 20%)' : 'Monthly Billing'}
              </div>
            </div>
          </div>

          <div className="rzp-header-right">
            <div className="rzp-amount-box">
              <span className="rzp-amount">{displayAmount}</span>
              <button
                type="button"
                className="rzp-currency-toggle"
                onClick={() => setCurrency((c) => (c === 'INR' ? 'USD' : 'INR'))}
                title="Switch display currency"
              >
                ({alternateAmount})
              </button>
            </div>
            {stage !== 'processing' && (
              <button
                type="button"
                className="rzp-close-btn"
                onClick={onClose}
                aria-label="Close payment gateway"
              >
                <i className="bi bi-x-lg" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {stage === 'processing' && (
          <div className="rzp-status-stage">
            <div className="rzp-spinner" />
            <h3>Processing payment...</h3>
            <p>Verifying HMAC-SHA256 signature via {getMethodSummary()}</p>
          </div>
        )}

        {stage === 'success' && receipt && (
          <div className="rzp-status-stage">
            <div className="rzp-success-icon">
              <i className="bi bi-check-lg" aria-hidden="true" />
            </div>
            <h3>Payment Successful!</h3>
            <p>
              Your <strong>{receipt.planName}</strong> plan (
              {receipt.billingCycle === 'annual' ? 'Annual' : 'Monthly'}) is now active.
            </p>

            <div className="rzp-receipt-box">
              {receipt.receiptNo && (
                <div className="rzp-receipt-row">
                  <span>Receipt No</span>
                  <code>{receipt.receiptNo}</code>
                </div>
              )}
              <div className="rzp-receipt-row">
                <span>Payment ID</span>
                <code>{receipt.paymentId}</code>
              </div>
              <div className="rzp-receipt-row">
                <span>Amount Paid</span>
                <strong>{receipt.amount}</strong>
              </div>
              <div className="rzp-receipt-row">
                <span>Method</span>
                <span>{receipt.method}</span>
              </div>
              <div className="rzp-receipt-row">
                <span>Date</span>
                <span>{receipt.date}</span>
              </div>
            </div>

            <div className="rzp-success-actions">
              <button type="button" className="modal-secondary-btn" onClick={handleCopyPaymentId}>
                <i className={`bi ${copiedId ? 'bi-check2' : 'bi-clipboard'}`} aria-hidden="true" />
                {copiedId ? 'Copied ID' : 'Copy ID'}
              </button>
              <button
                type="button"
                className="modal-secondary-btn"
                onClick={() => downloadReceiptTxt(receipt)}
              >
                <i className="bi bi-download" aria-hidden="true" /> Receipt
              </button>
              <button type="button" className="rzp-pay-btn" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {stage === 'failed' && (
          <div className="rzp-status-stage">
            <div className="rzp-fail-icon">
              <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            </div>
            <h3>Payment Declined</h3>
            <p>{errorMsg || 'Simulated bank decline. No amount was charged.'}</p>
            <div className="rzp-fail-actions">
              <button
                type="button"
                className="modal-secondary-btn"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rzp-pay-btn"
                onClick={() => setStage('checkout')}
              >
                Retry payment
              </button>
            </div>
          </div>
        )}

        {stage === 'checkout' && (
          <form className="rzp-body" onSubmit={handlePay}>
            <div className="rzp-sidebar">
              <div className="rzp-sidebar-label">Payment Options</div>
              {PAYMENT_METHODS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`rzp-method-btn ${method === item.id ? 'active' : ''}`}
                  onClick={() => {
                    setMethod(item.id);
                    setErrorMsg('');
                  }}
                >
                  <i className={`bi ${item.icon}`} aria-hidden="true" />
                  <div className="rzp-method-text">
                    <span className="rzp-method-title">{item.label}</span>
                    <span className="rzp-method-sub">{item.sub}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="rzp-content">
              <div className="rzp-contact-bar">
                <i className="bi bi-person-check" aria-hidden="true" />
                <span className="rzp-contact-email">{user?.email}</span>
                <input
                  type="tel"
                  className="rzp-phone-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-label="Phone number"
                />
              </div>

              {method === 'upi' && (
                <div className="rzp-panel">
                  <div className="rzp-qr-card">
                    <div className="rzp-qr-placeholder" aria-hidden="true">
                      <i className="bi bi-qr-code" />
                    </div>
                    <div className="rzp-qr-info">
                      <strong>Scan &amp; Pay with UPI</strong>
                      <span>Instant activation with any UPI app</span>
                      <div className="rzp-chip-row">
                        {UPI_APPS.map((app) => (
                          <button
                            key={app}
                            type="button"
                            className={`rzp-chip ${upiApp === app ? 'active' : ''}`}
                            onClick={() => setUpiApp(app)}
                          >
                            {app}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <label className="modal-field">
                    <span>Or enter UPI ID / VPA</span>
                    <input
                      type="text"
                      className="modal-text-input"
                      placeholder="username@okaxis"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                    />
                  </label>
                </div>
              )}

              {method === 'card' && (
                <div className="rzp-panel">
                  <label className="modal-field">
                    <span>Card Number</span>
                    <input
                      type="text"
                      className="modal-text-input"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardInput(e.target.value))}
                      placeholder="4242 4242 4242 4242"
                    />
                  </label>
                  <div className="rzp-card-row">
                    <label className="modal-field">
                      <span>Expiry (MM/YY)</span>
                      <input
                        type="text"
                        className="modal-text-input"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                        placeholder="12/28"
                      />
                    </label>
                    <label className="modal-field">
                      <span>CVV</span>
                      <input
                        type="password"
                        className="modal-text-input"
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) =>
                          setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="424"
                      />
                    </label>
                  </div>
                  <label className="modal-field">
                    <span>Cardholder Name</span>
                    <input
                      type="text"
                      className="modal-text-input"
                      value={cardName}
                      onChange={(e) => setCardName(e.target.value)}
                    />
                  </label>
                </div>
              )}

              {method === 'netbanking' && (
                <div className="rzp-panel">
                  <div className="rzp-panel-label">Select Popular Bank</div>
                  <div className="rzp-bank-grid">
                    {BANKS.map((bank) => (
                      <button
                        key={bank}
                        type="button"
                        className={`rzp-bank-item ${
                          selectedBank === bank ? 'active' : ''
                        }`}
                        onClick={() => setSelectedBank(bank)}
                      >
                        <i className="bi bi-bank" aria-hidden="true" />
                        <span>{bank}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {method === 'wallet' && (
                <div className="rzp-panel">
                  <div className="rzp-panel-label">Choose Digital Wallet</div>
                  <div className="rzp-bank-grid">
                    {WALLETS.map((wallet) => (
                      <button
                        key={wallet}
                        type="button"
                        className={`rzp-bank-item ${
                          selectedWallet === wallet ? 'active' : ''
                        }`}
                        onClick={() => setSelectedWallet(wallet)}
                      >
                        <i className="bi bi-wallet2" aria-hidden="true" />
                        <span>{wallet}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {method === 'paylater' && (
                <div className="rzp-panel">
                  <div className="rzp-panel-label">Select Pay Later / EMI Provider</div>
                  <div className="rzp-bank-grid">
                    {PAYLATER_PROVIDERS.map((provider) => (
                      <button
                        key={provider}
                        type="button"
                        className={`rzp-bank-item ${
                          selectedPayLater === provider ? 'active' : ''
                        }`}
                        onClick={() => setSelectedPayLater(provider)}
                      >
                        <i className="bi bi-calendar2-check" aria-hidden="true" />
                        <span>{provider}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {errorMsg && <div className="auth-error">{errorMsg}</div>}

              <div className="rzp-footer-actions">
                <button
                  type="button"
                  className="rzp-simulate-fail-btn"
                  onClick={() => setStage('failed')}
                >
                  Simulate decline
                </button>
                <button type="submit" className="rzp-pay-btn">
                  Pay {displayAmount}
                </button>
              </div>

              <div className="rzp-trust-bar">
                <i className="bi bi-shield-lock-fill" aria-hidden="true" />
                <span>Secured by Razorpay · HMAC-SHA256 Verified</span>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
