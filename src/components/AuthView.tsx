import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { User } from '../types';
import { Avatar } from './Avatar';

interface AuthViewProps {
  onAuthenticated: (user: User) => void;
}

const DEMO_ACCOUNTS = [
  {
    name: 'Maya Lin',
    email: 'maya@commons.social',
    note: 'Public profile · Group creator',
    avatar: '/src/assets/images/avatar_maya_1796637241542.jpg',
    first: 'Maya',
    last: 'Lin',
  },
  {
    name: 'Marcus Vance',
    email: 'marcus@commons.social',
    note: 'Private profile · Pending follow request',
    avatar: '/src/assets/images/avatar_marcus_1796637242392.jpg',
    first: 'Marcus',
    last: 'Vance',
  },
  {
    name: 'Elena Moretti',
    email: 'elena@commons.social',
    note: 'Public profile · Craft guild host',
    avatar: '/src/assets/images/avatar_elena_1796637243346.jpg',
    first: 'Elena',
    last: 'Moretti',
  },
  {
    name: 'Devon Lindqvist',
    email: 'devon@commons.social',
    note: 'Public profile · Industrial designer',
    avatar: '/src/assets/images/avatar_devon_1796637243460.jpg',
    first: 'Devon',
    last: 'Lindqvist',
  },
];

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('');
  const [nickname, setNickname] = useState('');
  const [aboutMe, setAboutMe] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>('');

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickSignIn(demoEmail: string) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: 'commons123' }),
      });
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('email', email);
      fd.append('password', password);
      fd.append('first_name', firstName);
      fd.append('last_name', lastName);
      fd.append('date_of_birth', dob);
      if (nickname.trim()) fd.append('nickname', nickname.trim());
      if (aboutMe.trim()) fd.append('about_me', aboutMe.trim());
      if (avatarFile) fd.append('avatar', avatarFile);

      const data = await apiRequest<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: fd,
      });
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  function handleAvatarChange(file: File | null) {
    setAvatarFile(file);
    if (!file) {
      setAvatarPreview('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
      <header className="w-full border-b border-neutral-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0">
            Commons
          </span>
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'login'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'register'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left editorial column */}
        <section className="lg:col-span-6 space-y-8">
          <div className="space-y-4">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-neutral-900 leading-[1.1] [text-wrap:balance]">
              A calmer place to share work, groups, and conversation.
            </h1>
            <p className="text-base text-neutral-600 leading-relaxed max-w-xl">
              Follow friends and makers with public or private profiles, publish posts with granular audience controls, host group events, and chat in real time.
            </p>
          </div>

          <div className="border border-neutral-200 rounded-xl overflow-hidden bg-white">
            <img
              src="/src/assets/images/post_architecture_1796637243716.jpg"
              alt="Sunlit community library courtyard"
              referrerPolicy="no-referrer"
              className="w-full h-56 object-cover"
            />
            <div className="p-5 border-t border-neutral-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-neutral-900 truncate">
                  Urban Sketchers & Architecture
                </p>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Community group · Saturday Morning Courtyard Sketch Walk
                </p>
              </div>
              <span className="font-mono text-xs text-neutral-500 tabular-nums whitespace-nowrap shrink-0">
                3 members
              </span>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-sm font-semibold text-neutral-900">
                Quick preview accounts
              </h2>
              <span className="text-xs text-neutral-500 font-mono">
                Password: commons123
              </span>
            </div>
            <div className="bg-white border border-neutral-200 rounded-xl divide-y divide-neutral-200">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={loading}
                  onClick={() => handleQuickSignIn(acct.email)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 transition-colors first:rounded-t-xl last:rounded-b-xl disabled:opacity-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={acct.avatar} firstName={acct.first} lastName={acct.last} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-neutral-900 truncate">{acct.name}</p>
                      <p className="text-xs text-neutral-500 truncate">{acct.note}</p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#1D4ED8] whitespace-nowrap shrink-0">
                    Sign in
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right form column */}
        <section className="lg:col-span-6">
          <div className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold text-neutral-900">
                {mode === 'login' ? 'Sign in to Commons' : 'Create your account'}
              </h2>
              <p className="text-sm text-neutral-500 mt-1">
                {mode === 'login'
                  ? 'Your session remains active until you choose to log out.'
                  : 'Required details are marked below. Avatar, nickname, and bio are optional.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-sm font-medium text-neutral-700 mb-1.5">
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-sm font-medium text-neutral-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-neutral-800"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Signing in...' : 'Sign in'}
                </button>

                <p className="text-center text-sm text-neutral-500 pt-2">
                  New to Commons?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className="font-medium text-[#1D4ED8] hover:underline"
                  >
                    Create an account
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-first" className="block text-sm font-medium text-neutral-700 mb-1.5">
                      First name *
                    </label>
                    <input
                      id="reg-first"
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Avery"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-last" className="block text-sm font-medium text-neutral-700 mb-1.5">
                      Last name *
                    </label>
                    <input
                      id="reg-last"
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Chen"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-sm font-medium text-neutral-700 mb-1.5">
                    Email address *
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="avery@example.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-password" className="block text-sm font-medium text-neutral-700 mb-1.5">
                      Password *
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-dob" className="block text-sm font-medium text-neutral-700 mb-1.5">
                      Date of birth *
                    </label>
                    <input
                      id="reg-dob"
                      type="date"
                      required
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-200 space-y-4">
                  <p className="text-xs font-medium text-neutral-500">
                    Optional profile details
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div>
                      <label htmlFor="reg-nick" className="block text-sm font-medium text-neutral-700 mb-1.5">
                        Nickname
                      </label>
                      <input
                        id="reg-nick"
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="averyc"
                        className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                        Avatar (JPEG, PNG, GIF)
                      </label>
                      <label className="flex items-center gap-2.5 px-3.5 py-2 border border-dashed border-neutral-300 rounded-lg text-sm text-neutral-600 hover:border-neutral-400 cursor-pointer transition-colors">
                        {avatarPreview ? (
                          <img
                            src={avatarPreview}
                            alt="Avatar preview"
                            className="w-6 h-6 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <Upload className="w-4 h-4 text-neutral-500 shrink-0" />
                        )}
                        <span className="truncate">
                          {avatarFile ? avatarFile.name : 'Choose image'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/gif"
                          className="hidden"
                          onChange={(e) => handleAvatarChange(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-about" className="block text-sm font-medium text-neutral-700 mb-1.5">
                      About me
                    </label>
                    <textarea
                      id="reg-about"
                      rows={3}
                      value={aboutMe}
                      onChange={(e) => setAboutMe(e.target.value)}
                      placeholder="Share a short note about what you make, study, or enjoy..."
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Creating account...' : 'Create account'}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
