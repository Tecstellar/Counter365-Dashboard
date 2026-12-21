import React from 'react';
import {
  ShieldCheck,
  Lock,
  Eye,
  Database,
  Smartphone,
  UserX,
  FileText,
  Mail,
  ArrowLeft,
  Printer,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  Clock,
  Building,
} from 'lucide-react';

interface PrivacyPolicyViewProps {
  isPublic?: boolean;
  onNavigateToLogin?: () => void;
  onBackToDashboard?: () => void;
  onOpenDeleteAccount?: () => void;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({
  isPublic = false,
  onNavigateToLogin,
  onBackToDashboard,
  onOpenDeleteAccount,
}) => {
  const lastUpdated = 'September 26, 2026';
  const effectiveDate = 'September 1, 2026';
  const contactEmail = 'counter365@tecstellar.com';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900 selection:bg-[#0A0A0A] selection:text-white font-sans transition-colors">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 bg-[#0A0A0A] text-white border-b border-white/10 px-4 sm:px-8 py-3.5 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 p-1.5 flex items-center justify-center shrink-0 shadow-sm border border-white/15">
            <img
              src="/assets/counter365-dark-theme-emblem.png"
              alt="Counter365 Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-sm tracking-wide text-white">COUNTER365</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-[#0A0A0A] border border-[#0A0A0A]/30 uppercase">
                Legal
              </span>
            </div>
            <p className="text-[11px] text-[#FAFAFA]/80">Privacy Policy &amp; Data Governance</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer shadow-xs"
            title="Print or Save as PDF"
          >
            <Printer className="w-3.5 h-3.5 text-white" />
            <span className="hidden sm:inline">Print / Save PDF</span>
          </button>

          {isPublic && onNavigateToLogin && (
            <button
              onClick={onNavigateToLogin}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#FAFAFA] text-[#0A0A0A] hover:bg-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <span>Admin Login</span>
              <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
            </button>
          )}

          {!isPublic && onBackToDashboard && (
            <button
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#FAFAFA] text-[#0A0A0A] hover:bg-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Hero Section */}
        <div className="p-6 sm:p-8 rounded-3xl border border-neutral-200 bg-white shadow-2xs space-y-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0A0A0A]/10 border border-[#0A0A0A]/20 text-[#0A0A0A] text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0A0A0A]" />
            <span>Official Counter365 Policy</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-neutral-900">
            Privacy Policy &amp; Data Protection Statement
          </h1>

          <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed max-w-3xl">
            This Privacy Policy describes how <strong className="text-neutral-900">Counter365</strong> (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;), developed and operated by <strong className="text-neutral-900">TECSTELLAR SOLUTIONS LLP</strong>, collects, processes, stores, and protects information when you use the Counter365 Mobile Application (Android and iOS), shop point-of-sale terminals, and the Counter365 Master Administration Portal.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-neutral-500 border-t border-neutral-200">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0A0A0A]" />
              <span>Effective Date: <strong className="text-neutral-900 font-medium">{effectiveDate}</strong></span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0A0A0A]" />
              <span>Last Updated: <strong className="text-neutral-900 font-medium">{lastUpdated}</strong></span>
            </div>
            <div className="flex items-center gap-1.5">
              <Building className="w-3.5 h-3.5 text-[#0A0A0A]" />
              <span>Operating Legal Entity: <strong className="text-neutral-900 font-medium">TECSTELLAR SOLUTIONS LLP</strong></span>
            </div>
          </div>
        </div>

        {/* Quick Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-5 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-2">
            <div className="w-8 h-8 rounded-xl bg-[#0A0A0A]/10 text-[#0A0A0A] flex items-center justify-center border border-[#0A0A0A]/20">
              <Lock className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-neutral-900 text-sm">256-Bit SSL/TLS Encryption</h3>
            <p className="text-neutral-600 leading-relaxed">
              All transactions, orders, and telemetry data are encrypted in transit and at rest with Supabase Row Level Security.
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-2">
            <div className="w-8 h-8 rounded-xl bg-[#0A0A0A]/10 text-[#0A0A0A] flex items-center justify-center border border-[#0A0A0A]/20">
              <UserX className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-neutral-900 text-sm">Right to Erasure</h3>
            <p className="text-neutral-600 leading-relaxed">
              Complete account and shop deletion requests are processed transparently via the built-in deletion lifecycle protocol.
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-2">
            <div className="w-8 h-8 rounded-xl bg-[#0A0A0A]/10 text-[#0A0A0A] flex items-center justify-center border border-[#0A0A0A]/20">
              <Eye className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-neutral-900 text-sm">Zero Data Brokering</h3>
            <p className="text-neutral-600 leading-relaxed">
              We never sell, rent, or trade shop business records, customer phone numbers, or revenue statistics to third-party advertisers.
            </p>
          </div>
        </div>

        {/* Policy Sections */}
        <div className="space-y-6 text-neutral-600 text-xs sm:text-sm leading-relaxed">
          {/* Section 1 */}
          <section className="p-6 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">1</span>
              <h2>Information We Collect</h2>
            </div>
            <p>
              When shop owners, supervisors, staff, cashiers, or clients interact with the Counter365 ecosystem, we collect information necessary to deliver point-of-sale invoicing and shop management services:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-neutral-600">
              <li>
                <strong className="text-neutral-900">Shop Business Profiles:</strong> Shop name, contact email, telephone number, business address, GSTIN/tax identifier, products catalog, and operational working hours.
              </li>
              <li>
                <strong className="text-neutral-900">User Account Credentials:</strong> Mobile phone number, full name, role assignment (Owner, Supervisor, Staff, Cashier), and authentication identifiers.
              </li>
              <li>
                <strong className="text-neutral-900">Customer Records:</strong> Customer full name, contact number, order logs, item selections, and payment status.
              </li>
              <li>
                <strong className="text-neutral-900">Billing &amp; Transaction Invoices:</strong> Invoice sequence numbers, subtotal amounts, discounts applied, taxes, total billed, payment method (Cash, UPI, Card), and payment fulfillment status. <span className="text-neutral-900 font-medium">Counter365 does not process or retain raw credit card numbers or banking PINs.</span>
              </li>
              <li>
                <strong className="text-neutral-900">Device Hardware &amp; Telemetry Data:</strong> As recorded in our telemetry system, we collect anonymous hardware identifiers, mobile platform (Android/iOS), OS build version, app build version, battery charging status, and network connection type to ensure reliable offline-first bill synchronization.
              </li>
              <li>
                <strong className="text-neutral-900">System Logs &amp; Error Diagnostics:</strong> Crash dumps, unhandled exception stack traces, and API latency measurements to diagnose and resolve software bugs.
              </li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="p-6 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">2</span>
              <h2>How We Use Collected Information</h2>
            </div>
            <p>
              Counter365 processes data strictly for legitimate operational, security, and contractual requirements:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-neutral-600">
              <li>Facilitating appointment scheduling, reminders, and calendar coordination for shop teams.</li>
              <li>Generating point-of-sale invoices, customer receipts, and daily shop closing reports.</li>
              <li>Providing multi-device synchronization so shop managers can access real-time metrics across tablet, phone, and web.</li>
              <li>Monitoring platform uptime, endpoint latency, and software exception alerts via the Master Admin Dashboard.</li>
              <li>Responding to support tickets submitted through the in-app support desk.</li>
              <li>Executing account deletion and privacy purge requests in compliance with statutory requirements.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="p-6 rounded-2xl border border-[#0A0A0A]/15 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">3</span>
              <h2>Data Storage, Architecture &amp; Security</h2>
            </div>
            <p>
              We enforce strict technical and organizational safeguards to protect your personal and commercial data:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-neutral-600">
              <li>
                <strong className="text-neutral-900">PostgreSQL Row Level Security (RLS):</strong> Our database implements granular RLS policies ensuring that each shop can only read and write their own data records.
              </li>
              <li>
                <strong className="text-neutral-900">Encryption in Transit &amp; at Rest:</strong> All client-to-server traffic is encrypted using TLS 1.3/HTTPS. Underlying database volumes are encrypted using industry-standard AES-256 encryption.
              </li>
              <li>
                <strong className="text-neutral-900">Role-Based Access Control:</strong> Super Administrator access to internal dashboards requires multi-factor authentication and strict IP/session auditing.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="p-6 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">4</span>
              <h2>Account Deletion &amp; Right to be Forgotten (GDPR / Indian DPDP Compliance)</h2>
            </div>
            <p>
              Counter365 upholds your absolute right to account deletion and permanent data erasure:
            </p>
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-200 space-y-2">
              <div className="flex items-center gap-2 font-bold text-neutral-900">
                <UserX className="w-4 h-4 text-[#0A0A0A]" />
                <span>How to Request Account Deletion</span>
              </div>
              <p className="text-neutral-700 text-xs leading-relaxed">
                Shops and registered users can initiate account deletion at any time through:
              </p>
              <ol className="list-decimal pl-5 space-y-1 text-xs text-neutral-600">
                <li>The in-app settings menu: <strong className="text-neutral-900">Settings &rarr; Account &rarr; Delete Account</strong>.</li>
                <li>Direct email submission to <strong className="text-neutral-900 font-mono">{contactEmail}</strong> with the subject line <em>&ldquo;Account Deletion Request&rdquo;</em> from your registered shop email address.</li>
              </ol>
              <p className="text-neutral-600 text-xs">
                Upon verified submission, your account enters the <strong className="text-neutral-900">Account Deletions Lifecycle</strong> (monitored in the Master Admin Dashboard), where personal identity records, profiles, and shop identifiers are permanently redacted and purged within 30 days, subject only to statutory tax record retention obligations.
              </p>
              {onOpenDeleteAccount && (
                <div className="pt-2">
                  <button
                    onClick={onOpenDeleteAccount}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-semibold cursor-pointer transition-colors shadow-xs"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>View Standalone Account Deletion Instructions &rarr;</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Section 5 */}
          <section className="p-6 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">5</span>
              <h2>Third-Party Service Providers</h2>
            </div>
            <p>
              We engage select third-party service providers solely to host, maintain, and support our application infrastructure:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-neutral-600">
              <li>
                <strong className="text-neutral-900">Supabase (PostgreSQL &amp; Auth Engine):</strong> Cloud database hosting, realtime WebSocket synchronization, and secure data storage.
              </li>
              <li>
                <strong className="text-neutral-900">Expo / React Native:</strong> Mobile application runtime and over-the-air update delivery.
              </li>
              <li>
                <strong className="text-neutral-900">Vercel:</strong> Web application hosting for the Counter365 administrative console.
              </li>
            </ul>
            <p className="text-xs text-neutral-500">
              Each vendor maintains independent SOC-2, ISO-27001, or GDPR compliance standards and is bound by data processing agreements prohibiting secondary use of merchant data.
            </p>
          </section>

          {/* Section 6 */}
          <section className="p-6 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">6</span>
              <h2>Children&rsquo;s Privacy Protection</h2>
            </div>
            <p>
              Our application and services are strictly targeted at commercial retail establishments and individuals aged 18 and older. We do not knowingly collect or solicit personal data from children under 13 years of age. If we learn that personal data of a minor has been inadvertently collected without verifiable parental consent, we take immediate steps to delete that information.
            </p>
          </section>

          {/* Section 7 */}
          <section className="p-6 rounded-2xl border border-neutral-200 bg-white shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-neutral-900 font-bold text-base">
              <span className="w-6 h-6 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono">7</span>
              <h2>Contact Us &amp; Grievance Redressal</h2>
            </div>
            <p>
              If you have any questions, concerns, or requests regarding this Privacy Policy or our data handling practices, please contact our Data Protection and Grievance Officer:
            </p>
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-200 space-y-1.5 text-xs">
              <div className="font-bold text-neutral-900 text-sm">Counter365 Data Protection Officer</div>
              <div className="text-neutral-700">Legal Entity: <strong className="text-neutral-900">TECSTELLAR SOLUTIONS LLP</strong></div>
              <div className="flex items-center gap-1.5 text-[#0A0A0A] font-mono font-bold">
                <Mail className="w-3.5 h-3.5" />
                <span>{contactEmail}</span>
              </div>
              <div className="text-neutral-600">Registered Office: 60, Subramaniam Rd, R.S. Puram, Coimbatore, Tamil Nadu 641002, India</div>
            </div>
          </section>
        </div>

        {/* Footer Notice */}
        <div className="pt-6 border-t border-neutral-200 text-center text-xs text-neutral-500 space-y-1">
          <p>&copy; {new Date().getFullYear()} Counter365. Owned &amp; Operated by <strong className="text-neutral-800">TECSTELLAR SOLUTIONS LLP</strong>. All rights reserved.</p>
          <p className="text-[11px] text-neutral-400">
            This policy applies to the Counter365 Mobile Application, Web Dashboard, and POS Services.
          </p>
        </div>
      </main>
    </div>
  );
};
