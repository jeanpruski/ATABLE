import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from 'react';
import { NavLink, Link, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Armchair,
  CalendarDays,
  Check,
  ChevronDown,
  ChefHat,
  CircleHelp,
  Clock3,
  Copy,
  Heart,
  House,
  Leaf,
  LockKeyhole,
  LogOut,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShoppingBasket,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Trash2,
  UnlockKeyhole,
  Utensils,
  X,
} from 'lucide-react';
import {
  aisles,
  euro,
  generateSchema,
  dateSchema,
  createMealSchedule,
  suggestStartDate,
  shiftISODate,
  nextMonday,
  type MealKind,
  type MoveMealInput,
  type MealDestination,
  modeLabels,
  quantityLabel,
  type AppState,
  type BasketLine,
  type Ingredient,
  type Meal,
  type Recipe,
  type RecipeInput,
  type User,
} from '@atable/shared';
import { api, ApiError } from './api';
const MenuCalendar = lazy(() =>
  import('./components/MenuCalendar').then((module) => ({ default: module.MenuCalendar })),
);

type Session = { initialized: boolean; requiresSetupToken: boolean; user: User | null };
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
const prettyDate = (date: string, style: 'short' | 'long' = 'short') =>
  new Intl.DateTimeFormat('fr-FR', {
    weekday: style === 'long' ? 'long' : 'short',
    day: 'numeric',
    month: style === 'long' ? 'long' : undefined,
  }).format(new Date(`${date}T12:00:00`));
const foodEmoji = (r: Recipe) =>
  r.tags.includes('Soupe')
    ? '🥣'
    : r.tags.includes('Wraps')
      ? '🌯'
      : r.main === 'Pâtes'
        ? '🍝'
        : r.main === 'Saumon' || r.main === 'Colin' || r.main === 'Thon'
          ? '🐟'
          : r.main === 'Poulet' || r.main === 'Dinde'
            ? '🍗'
            : r.main === 'Œufs'
              ? '🍳'
              : r.tags.includes('Au four')
                ? '🥕'
                : r.main === 'Champignons'
                  ? '🍄'
                  : '🥗';
const AppContext = createContext<{
  state: AppState;
  run: (path: string, method?: string, body?: unknown) => Promise<unknown>;
  busy: boolean;
  error: unknown;
  notify: (message: string) => void;
} | null>(null);
const useApp = () => useContext(AppContext)!;
function Button({
  children,
  onClick,
  variant = '',
  disabled = false,
  type = 'button',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <button
      type={type}
      className={`button ${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function IconButton({
  label,
  children,
  onClick,
  disabled = false,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="icon-button"
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const context = useContext(AppContext);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        ref={ref}
        tabIndex={-1}
        className={`modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Tab') {
            const elements = ref.current?.querySelectorAll<HTMLElement>(
              'button:not(:disabled),a[href],input,select,textarea',
            );
            if (elements?.length) {
              const first = elements[0]!,
                last = elements[elements.length - 1]!;
              if (
                e.shiftKey &&
                (document.activeElement === first || document.activeElement === ref.current)
              ) {
                e.preventDefault();
                last.focus();
              } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
              }
            }
          }
        }}
      >
        <header>
          <h2>{title}</h2>
          <IconButton label="Fermer" onClick={onClose}>
            <X size={22} />
          </IconButton>
        </header>
        {children}
        <ErrorText error={context?.error} />
      </section>
    </div>
  );
}
function ErrorText({ error }: { error: unknown }) {
  return error ? (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : 'Une erreur est survenue.'}
    </p>
  ) : null;
}
function Brand() {
  return (
    <span className="brand">
      <span className="brand-icon">
        <Utensils size={23} />
        <i />
      </span>
      à table<span className="brand-dot">.</span>
    </span>
  );
}

export default function App() {
  const query = useQuery({ queryKey: ['session'], queryFn: () => api<Session>('/session') });
  if (query.isPending)
    return (
      <div className="loading">
        <Brand />
        <p>On met la table…</p>
      </div>
    );
  if (query.isError)
    return (
      <div className="loading">
        <Brand />
        <ErrorText error={query.error} />
        <Button onClick={() => void query.refetch()}>Réessayer</Button>
      </div>
    );
  if (!query.data.user) return <Login session={query.data} />;
  return <Authenticated />;
}
function Login({ session }: { session: Session }) {
  const client = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const email = String(form.get('email')),
        password = String(form.get('password'));
      return session.initialized
        ? api('/login', 'POST', { email, password })
        : api('/setup', 'POST', {
            user: { name: String(form.get('name')), email, password },
            token: String(form.get('token') ?? ''),
          });
    },
    onSuccess: () => void client.invalidateQueries(),
    onError: setError,
  });
  return (
    <div className="login-page">
      <div className="login-visual">
        <Brand />
        <div>
          <span className="eyebrow">LE GOÛT DU QUOTIDIEN</span>
          <h1>
            On mange quoi,
            <br />
            <em>ce soir ?</em>
          </h1>
          <p>
            De bons petits plats, un panier bien pensé.
            <br />
            Et le plaisir de se retrouver à table.
          </p>
        </div>
        <p className="small">Votre cuisine, à deux.</p>
      </div>
      <main className="login-form">
        <div>
          <span className="eyebrow">VOTRE PETIT COIN CUISINE</span>
          <h2>{session.initialized ? 'Heureux de vous retrouver.' : 'Bienvenue à votre table.'}</h2>
          <p className="muted">
            {session.initialized
              ? 'Connectez-vous pour retrouver les menus de votre foyer.'
              : 'Créez le premier compte. Vous pourrez ensuite ajouter la deuxième personne dans les réglages.'}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              mutation.mutate(new FormData(e.currentTarget));
            }}
          >
            {!session.initialized && (
              <label>
                Prénom
                <input name="name" autoComplete="given-name" required maxLength={100} />
              </label>
            )}
            <label>
              Adresse e-mail
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Mot de passe
              <input
                name="password"
                aria-label="Mot de passe"
                type="password"
                autoComplete={session.initialized ? 'current-password' : 'new-password'}
                minLength={session.initialized ? 1 : 12}
                maxLength={128}
                required
              />
              {!session.initialized && <small>12 caractères minimum.</small>}
            </label>
            {!session.initialized && session.requiresSetupToken && (
              <label>
                Clé de première configuration
                <input name="token" type="password" required autoComplete="off" />
              </label>
            )}
            <ErrorText error={error} />
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending
                ? 'Un instant…'
                : session.initialized
                  ? 'Se connecter'
                  : 'Créer notre foyer'}
            </Button>
          </form>
          <p className="login-foot">
            <LockKeyhole size={15} /> Un espace privé, réservé à votre foyer.
          </p>
        </div>
      </main>
    </div>
  );
}
function Authenticated() {
  const client = useQueryClient();
  const [toast, setToast] = useState('');
  const [error, setError] = useState<unknown>(null);
  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 4000);
  };
  const query = useQuery({
    queryKey: ['state'],
    queryFn: () => api<AppState>('/state'),
    refetchInterval: 10000,
  });
  useEffect(() => {
    if (query.error instanceof ApiError && query.error.status === 401)
      void client.invalidateQueries({ queryKey: ['session'] });
  }, [query.error, client]);
  const mutation = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body?: unknown }) =>
      api(path, method, body),
    onMutate: ({ path, body }) => {
      setError(null);
      if (path !== '/shopping/check' && !path.startsWith('/shopping/extras/')) return;
      void client.cancelQueries({ queryKey: ['state'] });
      const previous = client.getQueryData<AppState>(['state']);
      if (previous && body && typeof body === 'object' && 'checked' in body) {
        const input = body as { ingredientId?: string; checked: boolean };
        client.setQueryData<AppState>(['state'], {
          ...previous,
          checked:
            path === '/shopping/check'
              ? input.checked
                ? [...new Set([...previous.checked, input.ingredientId!])]
                : previous.checked.filter((id) => id !== input.ingredientId)
              : previous.checked,
          extras: path.startsWith('/shopping/extras/')
            ? previous.extras.map((e) =>
                e.id === path.split('/').pop() ? { ...e, checked: input.checked } : e,
              )
            : previous.extras,
        });
      }
      return { previous };
    },
    onSuccess: async () => {
      setError(null);
      await client.invalidateQueries({ queryKey: ['state'] });
    },
    onError: (e, _variables, context) => {
      if (context?.previous) client.setQueryData(['state'], context.previous);
      setError(e);
      if (e instanceof ApiError && e.status === 409)
        void client.invalidateQueries({ queryKey: ['state'] });
      if (e instanceof ApiError && e.status === 401)
        void client.invalidateQueries({ queryKey: ['session'] });
    },
  });
  const run = async (path: string, method = 'POST', body?: unknown) =>
    mutation.mutateAsync({ path, method, body });
  if (query.isPending)
    return (
      <div className="loading">
        <Brand />
        <p>On retrouve vos recettes…</p>
      </div>
    );
  if (query.isError)
    return (
      <div className="loading">
        <ErrorText error={query.error} />
        <Button onClick={() => void client.invalidateQueries()}>Réessayer</Button>
      </div>
    );
  const state = query.data;
  const nav = [
    { to: '/', label: 'Accueil', icon: House },
    { to: '/menus', label: 'Menus', icon: CalendarDays },
    { to: '/courses', label: 'Courses', icon: ShoppingBasket },
    { to: '/placards', label: 'Placards', icon: Armchair },
    { to: '/recettes', label: 'Recettes', icon: ChefHat },
  ];
  return (
    <AppContext.Provider value={{ state, run, busy: mutation.isPending, error, notify }}>
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" aria-label="À Table — Accueil">
            <Brand />
          </Link>
          <nav aria-label="Navigation principale">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'}>
                <n.icon size={19} />
                <span>{n.label}</span>
              </NavLink>
            ))}
          </nav>
          <Link className="profile" to="/reglages" aria-label="Réglages du foyer">
            <span className="avatar">{state.user.name.slice(0, 1).toUpperCase()}</span>
            <Settings size={19} />
          </Link>
        </div>
      </header>
      <main className="main">
        {Boolean(error) && (
          <div className="global-error">
            <ErrorText error={error} />
            <IconButton label="Fermer l’erreur" onClick={() => setError(null)}>
              <X size={18} />
            </IconButton>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/menus" element={<Menus />} />
          <Route path="/courses" element={<Shopping />} />
          <Route path="/placards" element={<Pantry />} />
          <Route path="/recettes" element={<Recipes />} />
          <Route path="/reglages" element={<Preferences />} />
          <Route
            path="*"
            element={
              <div className="empty">
                <h1>Cette page n’est pas à la carte.</h1>
                <Link to="/">Retrouver l’accueil</Link>
              </div>
            }
          />
        </Routes>
      </main>
      <footer className="app-footer">
        <Brand />
        <span>Bien manger. Moins gaspiller. Profiter.</span>
        <span>Fait pour votre quotidien.</span>
      </footer>
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}
    </AppContext.Provider>
  );
}
function RecipeArt({ recipe, small = false }: { recipe: Recipe; small?: boolean }) {
  return (
    <div
      className={`recipe-art tone-${recipe.vegetarian ? 'green' : recipe.main === 'Poulet' || recipe.main === 'Dinde' ? 'sand' : 'peach'} ${small ? 'small' : ''}`}
      aria-hidden="true"
    >
      <span>{foodEmoji(recipe)}</span>
      <i />
      <b />
    </div>
  );
}
function Home() {
  const { state } = useApp();
  const remaining = state.plan?.meals.filter((m) => !m.cooked && m.recipeId) ?? [];
  const dinner =
    remaining.find((m) => m.date === today()) ?? remaining.find((m) => m.date >= today());
  const recipe = state.recipes.find((r) => r.id === dinner?.recipeId);
  const expiring = state.inventory.filter(
    (s) =>
      s.quantity > 0 &&
      s.expiresAt &&
      s.expiresAt <= new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
  );
  const portions = remaining.reduce((s, m) => s + m.servings, 0);
  return (
    <>
      <div className="page-greeting">
        <p>
          <span className="sun">☀</span> Bonjour {state.user.name}
          <span className="greeting-divider">/</span>
          <span className="muted">On se fait du bien ?</span>
        </p>
        <span className="today">{prettyDate(today(), 'long')}</span>
      </div>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">LES BONS REPAS COMMENCENT ICI</span>
          <h1>
            Moins de dépenses.
            <br />
            <em>Plus de plaisir.</em>
          </h1>
          <p>
            Des menus qui vous ressemblent,
            <br />
            des courses qui tombent juste.
          </p>
          <Link className="button tomato" to="/menus?generer=1">
            <Sparkles size={18} />
            {state.plan ? 'Repenser mes menus' : 'Composer mes menus'}
          </Link>
          <span className="hero-note">
            <Sprout size={16} /> Vos goûts, votre budget, moins de gaspillage.
          </span>
        </div>
        <div className="hero-photo" role="img" aria-label="Légumes colorés et repas maison">
          <span className="photo-note">
            <Heart size={16} /> Le plaisir de bien manger
          </span>
        </div>
      </section>
      <section className="stats-strip" aria-label="Votre budget">
        <div>
          <span className="stat-icon">
            <ShoppingBasket size={22} />
          </span>
          <div>
            <span>Panier restant estimé</span>
            <strong>{state.plan ? euro(state.basket.totalCents) : 'À composer'}</strong>
          </div>
        </div>
        <div>
          <span className="stat-icon yellow">
            <Utensils size={22} />
          </span>
          <div>
            <span>Coût consommé / personne</span>
            <strong>
              {portions ? euro(Math.round(state.basket.consumedCents / portions)) : 'À calculer'}
              <small> / repas restant</small>
            </strong>
          </div>
        </div>
        <div>
          <span className="stat-icon peach">
            <CalendarDays size={22} />
          </span>
          <div>
            <span>Achats enregistrés</span>
            <strong>
              {euro(state.purchases.totalCents)}
              <small>
                {' '}
                · {state.purchases.count} validation{state.purchases.count > 1 ? 's' : ''}
              </small>
            </strong>
          </div>
        </div>
      </section>
      <div className="home-columns">
        <section>
          <div className="section-heading">
            <div>
              <span className="eyebrow">ON PASSE À TABLE</span>
              <h2>{dinner?.date === today() ? 'Au menu aujourd’hui' : 'Le prochain bon repas'}</h2>
            </div>
            <Link to="/menus">
              Tous mes menus <ChevronDown size={16} />
            </Link>
          </div>
          {recipe && dinner ? (
            <article className="tonight-card">
              <RecipeArt recipe={recipe} />
              <div>
                <span className="eyebrow">
                  {prettyDate(dinner.date, 'long')} ·{' '}
                  {dinner.kind === 'dinner' ? 'Dîner' : 'Déjeuner'}
                </span>
                <h3>{recipe.name}</h3>
                <div className="recipe-meta">
                  <Clock3 size={15} />
                  {recipe.prepMinutes} min de préparation <span>·</span> {dinner.servings} personnes
                </div>
                <p className="muted">
                  {state.plan?.reasons.find((r) => !r.startsWith('Recherche')) ??
                    'Un repas simple, choisi pour votre semaine.'}
                </p>
                <Link className="text-link" to="/menus">
                  Cuisiner ce repas
                </Link>
              </div>
            </article>
          ) : (
            <div className="empty warm">
              <div className="empty-icon">
                <ChefHat size={34} />
              </div>
              <h3>Votre semaine se met à table.</h3>
              <p>
                Quelques préférences et nous vous proposons
                <br />
                vos premiers repas, avec leur liste de courses.
              </p>
              <Link className="button" to="/menus?generer=1">
                Préparer ma semaine
              </Link>
            </div>
          )}
        </section>
        <aside className="pantry-note">
          <span className="eyebrow">
            <Sprout size={17} /> RIEN NE SE PERD
          </span>
          <h2>
            Un petit tour
            <br />
            dans les placards ?
          </h2>
          <p>
            {expiring.length
              ? `${expiring.length} produit${expiring.length > 1 ? 's' : ''} à vérifier dans les prochains jours.`
              : 'Vos ingrédients déjà disponibles rendent les prochains menus encore plus malins.'}
          </p>
          {expiring.slice(0, 3).map((s) => (
            <div className="stock-preview" key={s.ingredientId}>
              <span>{state.ingredients.find((i) => i.id === s.ingredientId)?.name}</span>
              <small>{prettyDate(s.expiresAt!)}</small>
            </div>
          ))}
          <Link to="/placards" className="text-link">
            {expiring.length ? 'Voir les produits' : 'Renseigner mes stocks'}
          </Link>
          <Leaf className="note-leaf" size={100} strokeWidth={0.7} />
        </aside>
      </div>
      <div className="section-heading recipe-discover">
        <div>
          <span className="eyebrow">UN PEU D’INSPIRATION</span>
          <h2>Du simple. Du bon. Du fait maison.</h2>
        </div>
        <Link to="/recettes">Le carnet de recettes</Link>
      </div>
      <div className="inspiration-grid">
        {state.recipes
          .filter((r) => r.tags.includes('Au four'))
          .slice(0, 3)
          .map((r) => (
            <Link className="inspiration" to={`/recettes?recette=${r.id}`} key={r.id}>
              <RecipeArt recipe={r} small />
              <div>
                <h3>{r.name}</h3>
                <span>
                  <Clock3 size={14} />
                  {r.prepMinutes + r.cookMinutes} min <span className="dot">·</span>
                  {r.vegetarian ? 'Végétarien' : 'Fait maison'}
                </span>
              </div>
            </Link>
          ))}
      </div>
      <p className="estimation-note">
        <CircleHelp size={15} /> Les prix initiaux sont des estimations françaises, à ajuster à vos
        achats. Les économies ne sont pas encore mesurées.
      </p>
    </>
  );
}
function Generator({ onClose }: { onClose: () => void }) {
  const { state, run, busy } = useApp();
  const [error, setError] = useState<unknown>(null);
  const old = state.plan?.options;
  const proposedDate = suggestStartDate(state.plan?.meals ?? [], today());
  const [startDate, setStartDate] = useState(proposedDate);
  const [mealCount, setMealCount] = useState(old?.mealCount ?? state.plan?.meals.length ?? 7);
  const [people, setPeople] = useState(old?.people ?? 2);
  const [lunches, setLunches] = useState(old?.lunches ?? false);
  const [dinners, setDinners] = useState(old?.dinners ?? true);
  const [startMeal, setStartMeal] = useState<MealKind>(old?.startMeal ?? 'lunch');
  const [minVegetarian, setMinVegetarian] = useState(old?.minVegetarian ?? 2);
  const [minPleasure, setMinPleasure] = useState(old?.minPleasure ?? 1);
  const firstKind = lunches && dinners ? startMeal : lunches ? 'lunch' : 'dinner';
  const validCount = Number.isInteger(mealCount) && mealCount >= 1 && mealCount <= 28;
  const schedule =
    validCount && dateSchema.safeParse(startDate).success && (lunches || dinners)
      ? createMealSchedule({ startDate, mealCount, lunches, dinners, startMeal: firstKind })
      : [];
  const lastSlot = schedule.at(-1);
  const duration = schedule.length
    ? Math.round((Date.parse(lastSlot!.date) - Date.parse(startDate)) / 86400000) + 1
    : 0;
  const dateSuggestions = [
    { label: 'Aujourd’hui', date: today() },
    { label: 'Demain', date: shiftISODate(today(), 1) },
    { label: 'Lundi prochain', date: nextMonday(today()) },
  ];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    const options = {
      startDate,
      mealCount,
      startMeal: firstKind,
      people,
      lunches,
      dinners,
      budgetCents: Math.round(Number(f.get('budget')) * 100),
      maxPrep: Number(f.get('maxPrep')),
      maxCook: Number(f.get('maxCook')),
      minVegetarian: Math.min(minVegetarian, mealCount),
      minPleasure: Math.min(minPleasure, mealCount),
      mode: f.get('mode'),
      excluded: f.getAll('excluded'),
      priority: f.getAll('priority'),
      seed: Math.floor(Math.random() * 2147483647),
    };
    const parsed = generateSchema.safeParse(options);
    if (!parsed.success) {
      setError(new Error(parsed.error.issues.map((i) => i.message).join(' ')));
      return;
    }
    try {
      await run('/plan/generate', 'POST', parsed.data);
      onClose();
    } catch (e) {
      setError(e);
    }
  }
  return (
    <Modal title="Composez votre lot de repas" onClose={onClose} wide>
      <p className="muted">
        Choisissez un nombre de repas et votre date de départ. Le panier tiendra compte de vos
        stocks et des conditionnements.
      </p>
      <form onSubmit={(e) => void submit(e)}>
        <div className="form-grid">
          <label>
            Nombre de repas
            <input
              name="mealCount"
              type="number"
              min="1"
              max="28"
              value={mealCount || ''}
              onChange={(event) => setMealCount(Number(event.target.value))}
              required
            />
          </label>
          <label>
            À partir du
            <input
              name="startDate"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              required
            />
          </label>
        </div>
        <p className="date-proposal">
          {proposedDate === today()
            ? 'Date proposée : aujourd’hui.'
            : `Date proposée : ${prettyDate(proposedDate, 'long')}, prochain repas à préparer dans le menu actuel.`}
        </p>
        <div className="date-suggestions" role="group" aria-label="Dates de départ suggérées">
          {dateSuggestions.map((suggestion) => (
            <button
              type="button"
              key={suggestion.label}
              aria-pressed={startDate === suggestion.date}
              onClick={() => setStartDate(suggestion.date)}
            >
              {suggestion.label}
              <span>{prettyDate(suggestion.date)}</span>
            </button>
          ))}
        </div>
        <div className="checkbox-row">
          <label>
            <input
              name="lunches"
              type="checkbox"
              checked={lunches}
              onChange={(event) => setLunches(event.target.checked)}
            />{' '}
            Déjeuners
          </label>
          <label>
            <input
              name="dinners"
              type="checkbox"
              checked={dinners}
              onChange={(event) => setDinners(event.target.checked)}
            />{' '}
            Dîners
          </label>
        </div>
        {lunches && dinners && (
          <label>
            Premier repas
            <select
              name="startMeal"
              aria-label="Premier repas"
              value={startMeal}
              onChange={(event) => setStartMeal(event.target.value as MealKind)}
            >
              <option value="lunch">Déjeuner</option>
              <option value="dinner">Dîner</option>
            </select>
          </label>
        )}
        <div className="generation-preview" role="status" aria-live="polite">
          {lastSlot ? (
            <>
              <strong>
                {mealCount} repas pour {people} personne{people > 1 ? 's' : ''} · {duration} jour
                {duration > 1 ? 's' : ''}
              </strong>
              <p>
                Du {prettyDate(startDate, 'long')} ({firstKind === 'lunch' ? 'déjeuner' : 'dîner'})
                au {prettyDate(lastSlot.date, 'long')} (
                {lastSlot.kind === 'lunch' ? 'déjeuner' : 'dîner'}).
              </p>
              <details>
                <summary>Voir les dates proposées</summary>
                <ol>
                  {schedule.map((slot) => (
                    <li key={`${slot.date}-${slot.kind}`}>
                      <time dateTime={slot.date}>{prettyDate(slot.date, 'long')}</time>
                      <span>{slot.kind === 'lunch' ? 'Déjeuner' : 'Dîner'}</span>
                    </li>
                  ))}
                </ol>
              </details>
            </>
          ) : (
            <p>
              Choisissez entre 1 et 28 repas, une date et au moins un créneau pour voir la période
              proposée.
            </p>
          )}
        </div>
        {state.plan && (
          <p className="small muted generation-replacement-note">
            Ce lot remplacera le menu actif. Les repas verrouillés sont conservés uniquement sur les
            créneaux de l’aperçu.
          </p>
        )}
        <div className="form-grid">
          <label>
            Personnes
            <input
              name="people"
              type="number"
              min="1"
              max="8"
              value={people || ''}
              onChange={(event) => setPeople(Number(event.target.value))}
              required
            />
          </label>
          <label>
            Budget du panier (€)
            <input
              name="budget"
              type="number"
              min="1"
              max="2000"
              step="0.01"
              defaultValue={(old?.budgetCents ?? 5000) / 100}
              required
            />
          </label>
        </div>
        <label>
          Votre envie
          <select name="mode" defaultValue={old?.mode ?? 'balanced'}>
            {Object.entries(modeLabels).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="form-grid">
          <label>
            Préparation active max. (min)
            <input
              name="maxPrep"
              type="number"
              min="1"
              max="180"
              defaultValue={old?.maxPrep ?? 15}
              required
            />
          </label>
          <label>
            Cuisson max. (min)
            <input
              name="maxCook"
              type="number"
              min="0"
              max="600"
              defaultValue={old?.maxCook ?? 45}
              required
            />
          </label>
          <label>
            Repas végétariens minimum
            <input
              name="minVegetarian"
              type="number"
              min="0"
              max={validCount ? mealCount : 28}
              value={Math.min(minVegetarian, mealCount)}
              onChange={(event) => setMinVegetarian(Number(event.target.value))}
              required
            />
          </label>
          <label>
            Repas plaisir minimum
            <input
              name="minPleasure"
              type="number"
              min="0"
              max={validCount ? mealCount : 28}
              value={Math.min(minPleasure, mealCount)}
              onChange={(event) => setMinPleasure(Number(event.target.value))}
              required
            />
          </label>
        </div>
        <details className="advanced">
          <summary>
            <SlidersHorizontal size={16} /> Ingrédients à exclure ou à utiliser
          </summary>
          <div className="form-grid">
            <label>
              Exclure
              <select name="excluded" multiple defaultValue={old?.excluded ?? []}>
                {state.ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Utiliser en priorité
              <select name="priority" multiple defaultValue={old?.priority ?? []}>
                {state.ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <small>
            Maintenez Ctrl ou ⌘ pour sélectionner plusieurs ingrédients. Les exclusions sont
            obligatoires ; les priorités orientent le score.
          </small>
        </details>
        <ErrorText error={error} />
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            <Sparkles size={17} />
            {busy ? 'On compose vos repas…' : 'Générer mes menus'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Menus() {
  const { state, run, busy, notify } = useApp();
  const [params, setParams] = useSearchParams();
  const [generator, setGenerator] = useState(params.has('generer'));
  const [detail, setDetail] = useState<Recipe | null>(null);
  const [edit, setEdit] = useState<Meal | null>(null);
  const [cook, setCook] = useState<Meal | null>(null);
  const [swap, setSwap] = useState<Meal | null>(null);
  const [pendingMove, setPendingMove] = useState<{
    input: MoveMealInput;
    source: Meal;
    target: Meal | undefined;
  } | null>(null);
  const mealName = (meal: Meal) =>
    state.recipes.find((recipe) => recipe.id === meal.recipeId)?.name ??
    meal.title ??
    (meal.type === 'out' ? 'Restaurant ou livraison' : 'Repas libre');
  const executeMove = async (input: MoveMealInput) => {
    try {
      const result = (await run('/plan/move', 'POST', input)) as {
        swapped: boolean;
        unchanged: boolean;
      };
      setPendingMove(null);
      if (!result.unchanged)
        notify(
          result.swapped
            ? 'Repas échangés. Le programme est à jour.'
            : 'Repas déplacé. Le programme est à jour.',
        );
    } catch {
      /* The shared error banner and dialog report the error; the server keeps the previous arrangement. */
    }
  };
  const requestMove = (source: Meal, to: MealDestination) => {
    if (busy || source.cooked || (source.date === to.date && source.kind === to.kind)) return;
    const target = state.plan?.meals.find((meal) => meal.date === to.date && meal.kind === to.kind);
    if (target?.cooked) {
      notify('Ce créneau contient un repas déjà préparé.');
      return;
    }
    const input: MoveMealInput = {
      mealId: source.id,
      from: { date: source.date, kind: source.kind, recipeId: source.recipeId },
      to,
      expectedTargetId: target?.id ?? null,
      confirmLocked: false,
    };
    const currentSource = state.plan?.meals.find((meal) => meal.id === source.id);
    if (source.locked || currentSource?.locked || target?.locked)
      setPendingMove({ input, source, target });
    else void executeMove(input);
  };
  const listView = params.get('vue') === 'liste';
  const changeView = (view: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('vue', view);
      return next;
    });
  const renderMeal = (meal: Meal) => (
    <PlannedMeal
      key={meal.id}
      meal={meal}
      onDetail={setDetail}
      onEdit={setEdit}
      onCook={setCook}
      onSwap={setSwap}
    />
  );
  const closeGenerator = () => {
    setGenerator(false);
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('generer');
      return next;
    });
  };
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">VOTRE SEMAINE, EN PLUS SIMPLE</span>
          <h1>
            Les menus<span className="serif-dot">.</span>
          </h1>
          <p className="muted">De quoi se régaler, avec un panier bien pensé.</p>
        </div>
        <Button onClick={() => setGenerator(true)}>
          <Sparkles size={18} />
          {state.plan ? 'Régénérer mes menus' : 'Composer mes menus'}
        </Button>
      </div>
      {state.plan ? (
        <>
          <div className="menu-summary">
            <span>
              <CalendarDays size={18} />
              {prettyDate(state.plan.options.startDate, 'long')} · {state.plan.meals.length} repas
              sur {state.plan.options.days} jour{state.plan.options.days > 1 ? 's' : ''}
            </span>
            <span>{modeLabels[state.plan.options.mode]}</span>
            <strong>Panier restant : {euro(state.basket.totalCents)}</strong>
            <Link to="/courses">Voir les courses</Link>
          </div>
          {state.basket.totalCents > state.plan.options.budgetCents && (
            <p className="warning">
              Le panier dépasse votre objectif de{' '}
              {euro(state.basket.totalCents - state.plan.options.budgetCents)}. Le générateur
              cherche un compromis sans garantie d’optimum.
            </p>
          )}
          <div className="menu-view-toolbar">
            <div className="menu-view-toggle" role="group" aria-label="Affichage des menus">
              <button
                type="button"
                aria-pressed={!listView}
                onClick={() => changeView('calendrier')}
              >
                <CalendarDays size={16} /> Calendrier
              </button>
              <button type="button" aria-pressed={listView} onClick={() => changeView('liste')}>
                Liste
              </button>
            </div>
            <span className="menu-view-hint">
              {state.plan.meals.length} repas planifiés · à votre rythme
            </span>
          </div>
          {listView ? (
            <div className="menu-list">{state.plan.meals.map((meal) => renderMeal(meal))}</div>
          ) : (
            <Suspense fallback={<p className="muted">Chargement du calendrier…</p>}>
              <MenuCalendar
                meals={state.plan.meals}
                renderMeal={renderMeal}
                onMove={requestMove}
                mealName={mealName}
                busy={busy}
              />
            </Suspense>
          )}
          <div className="recommendation">
            <Sprout size={22} />
            <div>
              <strong>Pourquoi ces menus ?</strong>
              {state.plan.reasons.map((r, i) => (
                <p key={i}>{r}</p>
              ))}
              <small>
                Ces raisons décrivent la génération initiale. Le panier affiché est recalculé après
                chaque modification.
              </small>
            </div>
          </div>
        </>
      ) : (
        <div className="empty">
          <ChefHat size={44} />
          <h2>Le prochain bon repas commence ici.</h2>
          <p>
            Choisissez vos jours, votre budget et vos envies.
            <br />
            On s’occupe de rapprocher les recettes et les ingrédients.
          </p>
          <Button onClick={() => setGenerator(true)}>Composer ma première semaine</Button>
        </div>
      )}
      {generator && <Generator onClose={closeGenerator} />}{' '}
      {detail && <RecipeDetail recipe={detail} onClose={() => setDetail(null)} />}{' '}
      {edit && <MealEditor meal={edit} onClose={() => setEdit(null)} />}{' '}
      {cook && (
        <Modal title="Ce repas est prêt ?" onClose={() => setCook(null)}>
          <p>
            La confirmation déduit les ingrédients de vos stocks, pour les {cook.servings} personnes
            prévues. Vérifiez d’abord que les courses et les quantités du placard sont à jour.
          </p>
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setCook(null)}>
              Pas encore
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                void run(`/plan/items/${cook.id}/cook`)
                  .then(() => {
                    setCook(null);
                    notify('Bon appétit ! Les stocks sont à jour.');
                  })
                  .catch(() => {})
              }
            >
              Confirmer la préparation
            </Button>
          </div>
        </Modal>
      )}
      {swap && (
        <MoveMealDialog
          meal={swap}
          onClose={() => setSwap(null)}
          onMove={(to) => {
            setSwap(null);
            requestMove(swap, to);
          }}
        />
      )}
      {pendingMove && (
        <Modal title="Déplacer un repas verrouillé ?" onClose={() => setPendingMove(null)}>
          <p>
            <strong>{mealName(pendingMove.source)}</strong> sera placé le{' '}
            {prettyDate(pendingMove.input.to.date, 'long')}, au{' '}
            {pendingMove.input.to.kind === 'lunch' ? 'déjeuner' : 'dîner'}.
          </p>
          {pendingMove.target && (
            <p>
              <strong>{mealName(pendingMove.target)}</strong> prendra son ancien créneau du{' '}
              {prettyDate(pendingMove.source.date, 'long')}, au{' '}
              {pendingMove.source.kind === 'lunch' ? 'déjeuner' : 'dîner'}.
            </p>
          )}
          <p className="muted">
            Un ou plusieurs repas sont verrouillés. Leurs verrous seront conservés après le
            déplacement.
          </p>
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setPendingMove(null)} disabled={busy}>
              Annuler
            </Button>
            <Button
              disabled={busy}
              onClick={() => void executeMove({ ...pendingMove.input, confirmLocked: true })}
            >
              Confirmer le déplacement
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
function PlannedMeal({
  meal,
  onDetail,
  onEdit,
  onCook,
  onSwap,
}: {
  meal: Meal;
  onDetail: (recipe: Recipe) => void;
  onEdit: (meal: Meal) => void;
  onCook: (meal: Meal) => void;
  onSwap: (meal: Meal) => void;
}) {
  const { state, run, busy } = useApp();
  const r = state.recipes.find((recipe) => recipe.id === meal.recipeId);
  return (
    <article className={`meal-row ${meal.cooked ? 'cooked' : ''}`}>
      <div className="meal-date">
        <strong>{prettyDate(meal.date)}</strong>
        <span>{meal.kind === 'dinner' ? 'Dîner' : 'Déjeuner'}</span>
      </div>
      {r ? (
        <RecipeArt recipe={r} small />
      ) : (
        <div className="free-art">
          <Utensils />
        </div>
      )}
      <div className="meal-info">
        <button className="title-button" onClick={() => r && onDetail(r)} disabled={!r}>
          <h3>
            {r?.name ??
              meal.title ??
              (meal.type === 'out' ? 'Restaurant ou livraison' : 'Repas libre')}
          </h3>
        </button>
        <span className="recipe-meta">
          {r && (
            <>
              <Clock3 size={14} />
              {r.prepMinutes + r.cookMinutes} min <span>·</span>
            </>
          )}
          {meal.servings} personnes{' '}
          {meal.cooked && (
            <span className="cooked-label">
              <Check size={14} /> Préparé
            </span>
          )}
        </span>
      </div>
      <div className="meal-actions">
        <IconButton
          label={meal.locked ? 'Déverrouiller' : 'Verrouiller'}
          disabled={busy || meal.cooked}
          onClick={() =>
            void run(`/plan/items/${meal.id}`, 'PATCH', { locked: !meal.locked }).catch(() => {})
          }
        >
          {meal.locked ? <LockKeyhole size={18} /> : <UnlockKeyhole size={18} />}
        </IconButton>
        <IconButton
          label="Remplacer ce repas"
          disabled={busy || meal.locked || meal.cooked}
          onClick={() => onEdit(meal)}
        >
          <RefreshCw size={18} />
        </IconButton>
        <IconButton
          label="Déplacer ce repas"
          disabled={busy || meal.cooked}
          onClick={() => onSwap(meal)}
        >
          <CalendarDays size={18} />
        </IconButton>
        {r && !meal.cooked && (
          <Button variant="ghost compact" onClick={() => onCook(meal)}>
            <ChefHat size={16} /> Cuisiné
          </Button>
        )}
      </div>
    </article>
  );
}
function MoveMealDialog({
  meal,
  onClose,
  onMove,
}: {
  meal: Meal;
  onClose: () => void;
  onMove: (to: MealDestination) => void;
}) {
  const { state, busy } = useApp();
  const [date, setDate] = useState(meal.date);
  const [kind, setKind] = useState(meal.kind);
  const target = state.plan?.meals.find(
    (item) => item.date === date && item.kind === kind && item.id !== meal.id,
  );
  const targetName = target
    ? (state.recipes.find((recipe) => recipe.id === target.recipeId)?.name ??
      target.title ??
      'Repas libre')
    : null;
  const unchanged = date === meal.date && kind === meal.kind;
  return (
    <Modal title="Déplacer ce repas" onClose={onClose}>
      <p className="muted">
        Choisissez une date et un créneau. Si un repas est déjà prévu, les deux repas seront
        échangés.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onMove({ date, kind });
        }}
      >
        <label>
          Nouvelle date
          <input
            name="moveDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
        <label>
          Créneau
          <select
            aria-label="Créneau de destination"
            value={kind}
            onChange={(event) => setKind(event.target.value as MealKind)}
          >
            <option value="lunch">Déjeuner</option>
            <option value="dinner">Dîner</option>
          </select>
        </label>
        {!unchanged && (
          <p className={target?.cooked ? 'warning' : 'move-destination-note'}>
            {target?.cooked
              ? 'Ce repas a déjà été préparé. Choisissez un autre créneau.'
              : targetName
                ? `Échange avec : ${targetName}.`
                : 'Créneau libre : le repas sera déplacé à cette date.'}
          </p>
        )}
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy || unchanged || !date || !!target?.cooked}>
            {target ? 'Échanger les repas' : 'Déplacer le repas'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function MealEditor({ meal, onClose }: { meal: Meal; onClose: () => void }) {
  const { state, run, busy } = useApp();
  const [type, setType] = useState(meal.type);
  const [selected, setSelected] = useState(meal.recipeId ?? state.recipes[0]!.id);
  const next = state.recipes.find((r) => r.id === selected);
  return (
    <Modal title="Une autre envie ?" onClose={onClose}>
      <p className="muted">Le panier sera recalculé dès la modification.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(`/plan/items/${meal.id}`, 'PATCH', {
            type,
            recipeId: type === 'recipe' ? selected : null,
            title: type === 'recipe' ? null : String(f.get('title')),
            servings: Number(f.get('servings')),
          })
            .then(onClose)
            .catch(() => {});
        }}
      >
        <label>
          Type de repas
          <select value={type} onChange={(e) => setType(e.target.value as Meal['type'])}>
            <option value="recipe">Une recette</option>
            <option value="free">Repas libre / restes</option>
            <option value="out">Restaurant ou livraison</option>
          </select>
        </label>
        {type === 'recipe' ? (
          <label>
            Recette
            <select value={selected} onChange={(e) => setSelected(e.target.value)}>
              {state.recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Votre repas
            <input
              name="title"
              defaultValue={
                meal.title ??
                (type === 'out' ? 'Restaurant ou livraison' : 'Restes du repas précédent')
              }
              required
              maxLength={120}
            />
          </label>
        )}
        <label>
          Personnes
          <input
            name="servings"
            type="number"
            min="1"
            max="8"
            defaultValue={meal.servings}
            required
          />
        </label>
        {next && type === 'recipe' && (
          <p className="muted">
            {next.prepMinutes} min de préparation · {next.cookMinutes} min de cuisson. Ce
            remplacement est un choix manuel.
          </p>
        )}
        {type === 'free' && (
          <p className="muted">
            Les restes et les repas libres ne génèrent aucun achat ni mouvement de stock.
          </p>
        )}
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            Enregistrer le repas
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function ShoppingCheckbox({
  label,
  checked,
  disabled,
  save,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  save: (value: boolean) => Promise<unknown>;
}) {
  const [value, setValue] = useState(checked);
  useEffect(() => setValue(checked), [checked]);
  return (
    <input
      aria-label={label}
      type="checkbox"
      checked={value}
      disabled={disabled}
      onChange={(event) => {
        const next = event.currentTarget.checked;
        setValue(next);
        void save(next).catch(() => setValue(checked));
      }}
    />
  );
}
function Shopping() {
  const { state, run, busy, notify } = useApp();
  const [line, setLine] = useState<BasketLine | null>(null);
  const [adding, setAdding] = useState(false);
  const [purchase, setPurchase] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const needed = state.basket.lines.filter((l) => l.missing > 0);
  const checked = needed.filter((l) => state.checked.includes(l.ingredientId));
  const extrasTotal = state.extras.reduce((n, e) => n + e.quantity * e.priceCents, 0);
  const selectedTotal =
    checked.reduce((n, l) => n + (l.totalCents ?? 0), 0) +
    state.extras.filter((e) => e.checked).reduce((n, e) => n + e.quantity * e.priceCents, 0);
  async function copy() {
    const text = [
      'À Table — Liste de courses',
      ...needed.map(
        (l) =>
          `${state.checked.includes(l.ingredientId) ? '☑' : '☐'} ${l.name} : ${l.packages} × ${quantityLabel(l.packQuantity, l.unit)} — ${l.totalCents === null ? 'prix inconnu' : euro(l.totalCents)}`,
      ),
      ...state.extras.map(
        (e) =>
          `${e.checked ? '☑' : '☐'} ${e.name} × ${e.quantity} — ${euro(e.priceCents * e.quantity)}`,
      ),
      `Total estimé : ${euro(state.basket.totalCents + extrasTotal)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      notify('Liste copiée.');
    } catch {
      notify('La copie nécessite HTTPS ou localhost.');
    }
  }
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">JUSTE CE QU’IL FAUT</span>
          <h1>
            Les courses<span className="serif-dot">.</span>
          </h1>
          <p className="muted">Votre liste partagée, regroupée par rayon.</p>
        </div>
        <div className="button-group no-print">
          <IconButton label="Copier la liste" onClick={() => void copy()}>
            <Copy size={19} />
          </IconButton>
          <IconButton label="Imprimer ou enregistrer en PDF" onClick={() => window.print()}>
            <Printer size={19} />
          </IconButton>
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus size={18} /> Ajouter un produit
          </Button>
        </div>
      </div>
      <div className="shopping-layout">
        <section>
          {!state.plan && !state.extras.length && (
            <div className="empty">
              <ShoppingBasket size={42} />
              <h2>Votre panier attend ses recettes.</h2>
              <p>Composez un menu ou ajoutez vos produits du quotidien.</p>
              <Link className="button" to="/menus?generer=1">
                Composer mes menus
              </Link>
            </div>
          )}
          {aisles.map((aisle) => {
            const lines = needed.filter((l) => l.aisle === aisle);
            if (!lines.length) return null;
            return (
              <section className="shopping-section" key={aisle}>
                <h2>
                  {aisle}
                  <small>
                    {lines.length} produit{lines.length > 1 ? 's' : ''}
                  </small>
                </h2>
                {lines.map((l) => (
                  <div
                    className={`shopping-line ${state.checked.includes(l.ingredientId) ? 'checked' : ''}`}
                    key={l.ingredientId}
                  >
                    <label className="product-check">
                      <ShoppingCheckbox
                        label={`Cocher ${l.name}`}
                        checked={state.checked.includes(l.ingredientId)}
                        disabled={busy}
                        save={(checked) =>
                          run('/shopping/check', 'PUT', { ingredientId: l.ingredientId, checked })
                        }
                      />
                      <span>
                        <strong>{l.name}</strong>
                        <small>
                          {l.packages} × {quantityLabel(l.packQuantity, l.unit)}{' '}
                          <span className="dot">·</span> {quantityLabel(l.missing, l.unit)}{' '}
                          manquants
                        </small>
                      </span>
                    </label>
                    <button className="price-button" onClick={() => setLine(l)}>
                      {l.totalCents === null ? 'Prix inconnu' : euro(l.totalCents)}
                      <small>
                        {l.source === 'manual' ? 'Prix saisi' : 'Estimation'}{' '}
                        <ChevronDown size={12} />
                      </small>
                    </button>
                  </div>
                ))}
              </section>
            );
          })}
          {state.extras.length > 0 && (
            <section className="shopping-section">
              <h2>En plus des recettes</h2>
              {state.extras.map((e) => (
                <div className={`shopping-line ${e.checked ? 'checked' : ''}`} key={e.id}>
                  <label className="product-check">
                    <ShoppingCheckbox
                      label={`Cocher ${e.name}`}
                      checked={e.checked}
                      disabled={busy}
                      save={(checked) => run(`/shopping/extras/${e.id}`, 'PATCH', { checked })}
                    />
                    <span>
                      <strong>{e.name}</strong>
                      <small>Quantité : {e.quantity}</small>
                    </span>
                  </label>
                  <strong>{euro(e.priceCents * e.quantity)}</strong>
                  <IconButton
                    label={`Supprimer ${e.name}`}
                    onClick={() => void run(`/shopping/extras/${e.id}`, 'DELETE').catch(() => {})}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              ))}
            </section>
          )}
          {state.plan && needed.length === 0 && (
            <div className="empty warm">
              <Check size={36} />
              <h2>Tout est déjà au placard.</h2>
              <p>Les ingrédients des repas restants sont disponibles.</p>
            </div>
          )}
          {state.basket.lines.some((l) => l.missing === 0) && (
            <details className="advanced">
              <summary>
                <Check size={16} /> Déjà disponibles (
                {state.basket.lines.filter((l) => l.missing === 0).length})
              </summary>
              {state.basket.lines
                .filter((l) => l.missing === 0)
                .map((l) => (
                  <p key={l.ingredientId}>
                    {l.name} · {quantityLabel(l.required, l.unit)}
                  </p>
                ))}
            </details>
          )}
        </section>
        <aside className="basket-summary">
          <span className="eyebrow">LE PANIER BIEN PENSÉ</span>
          <h2>On fait le point.</h2>
          <div className="summary-line">
            <span>Pour les recettes</span>
            <strong>{euro(state.basket.totalCents)}</strong>
          </div>
          <div className="summary-line">
            <span>Produits ajoutés</span>
            <strong>{euro(extrasTotal)}</strong>
          </div>
          <div className="summary-total">
            <span>Total estimé</span>
            <strong>{euro(state.basket.totalCents + extrasTotal)}</strong>
          </div>
          {state.basket.unknownPrices.length > 0 && (
            <p className="warning">
              {state.basket.unknownPrices.length} prix inconnu(s), non inclus dans le total.
            </p>
          )}
          <p className="small muted">
            Des paquets entiers, après déduction des stocks disponibles. Les prix initiaux restent
            indicatifs.
          </p>
          <div className="shopping-progress">
            <span>
              {checked.length + state.extras.filter((e) => e.checked).length} /{' '}
              {needed.length + state.extras.length} produits cochés
            </span>
            <progress
              max={Math.max(1, needed.length + state.extras.length)}
              value={checked.length + state.extras.filter((e) => e.checked).length}
            />
          </div>
          <Button
            className="full no-print"
            disabled={busy || (!checked.length && !state.extras.some((e) => e.checked))}
            onClick={() => setPurchase(true)}
          >
            <Check size={17} /> Valider mes achats
          </Button>
          <small className="muted">
            Seuls les produits cochés seront enregistrés et ajoutés au stock.
          </small>
        </aside>
      </div>
      {line && <ShoppingDetail line={line} onClose={() => setLine(null)} />}{' '}
      {adding && (
        <Modal title="Un petit quelque chose en plus" onClose={() => setAdding(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run('/shopping/extras', 'POST', {
                name: String(f.get('name')),
                quantity: Number(f.get('quantity')),
                priceCents: Math.round(Number(f.get('price')) * 100),
              })
                .then(() => setAdding(false))
                .catch(() => {});
            }}
          >
            <label>
              Produit
              <input name="name" required maxLength={120} />
            </label>
            <div className="form-grid">
              <label>
                Nombre d’unités
                <input name="quantity" type="number" min="1" max="100" defaultValue="1" required />
              </label>
              <label>
                Prix par unité (€)
                <input name="price" type="number" min="0" max="10000" step="0.01" required />
              </label>
            </div>
            <p className="small muted">
              Ces produits sont comptés dans vos dépenses. Sans ingrédient associé, ils ne sont pas
              ajoutés au placard numérique.
            </p>
            <div className="modal-actions">
              <Button type="submit" disabled={busy}>
                Ajouter à la liste
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {purchase && (
        <Modal title="Les courses sont faites ?" onClose={() => setPurchase(false)}>
          <p>
            Enregistrer les produits cochés pour <strong>{euro(selectedTotal)}</strong> et ajouter
            les quantités achetées aux stocks ?
          </p>
          <p className="muted">
            Ajustez les prix avant validation pour que le montant enregistré corresponde à votre
            ticket.
          </p>
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setPurchase(false)}>
              Vérifier la liste
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                void run('/shopping/purchase', 'POST', { requestId })
                  .then(() => {
                    setPurchase(false);
                    setRequestId(crypto.randomUUID());
                    notify('Achats enregistrés et placards mis à jour.');
                  })
                  .catch(() => {})
              }
            >
              Confirmer les achats
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
function ShoppingDetail({ line, onClose }: { line: BasketLine; onClose: () => void }) {
  const { run, busy } = useApp();
  return (
    <Modal title={line.name} onClose={onClose}>
      <dl className="detail-grid">
        <dt>Quantité des recettes</dt>
        <dd>{quantityLabel(line.required, line.unit)}</dd>
        <dt>Déjà disponible</dt>
        <dd>{quantityLabel(line.available, line.unit)}</dd>
        <dt>À acheter</dt>
        <dd>
          {line.packages} × {quantityLabel(line.packQuantity, line.unit)}
        </dd>
        <dt>Restant après les repas</dt>
        <dd>{quantityLabel(line.remaining, line.unit)}</dd>
      </dl>
      <p className="muted">Utilisé dans : {line.recipeNames.join(' · ')}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(`/prices/${line.productId}`, 'PUT', {
            priceCents: Math.round(Number(f.get('price')) * 100),
          })
            .then(onClose)
            .catch(() => {});
        }}
      >
        <label>
          Prix du paquet (€)
          <input
            name="price"
            type="number"
            min="0"
            max="10000"
            step="0.01"
            defaultValue={(line.priceCents ?? 0) / 100}
            required
          />
        </label>
        <div className="modal-actions">
          <Button type="submit" disabled={busy || !line.productId}>
            Mettre à jour le prix
          </Button>
        </div>
      </form>
      <Link className="text-link" to="/placards" onClick={onClose}>
        Corriger la quantité déjà disponible
      </Link>
    </Modal>
  );
}
function Pantry() {
  const { state } = useApp();
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('Tous');
  const locations = ['Tous', 'Réfrigérateur', 'Congélateur', 'Placard', 'Épices et condiments'];
  const rows = state.inventory.filter(
    (s) =>
      s.quantity > 0 &&
      (location === 'Tous' || s.location === location) &&
      state.ingredients
        .find((i) => i.id === s.ingredientId)!
        .name.toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">ON CUISINE AUSSI CE QU’ON A</span>
          <h1>
            Les placards<span className="serif-dot">.</span>
          </h1>
          <p className="muted">Un seul stock partagé, du réfrigérateur aux épices.</p>
        </div>
        <Button onClick={() => setEditing(state.ingredients[0]!)}>
          <Plus size={18} /> Ajouter un ingrédient
        </Button>
      </div>
      <div className="toolbar">
        <div className="search">
          <Search size={18} />
          <input
            aria-label="Rechercher dans les placards"
            placeholder="Un ingrédient à retrouver…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="chips">
          {locations.map((l) => (
            <button
              key={l}
              className={location === l ? 'active' : ''}
              onClick={() => setLocation(l)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div className="inventory-grid">
          {rows.map((s) => {
            const i = state.ingredients.find((i) => i.id === s.ingredientId)!;
            const expired = s.expiresAt && s.expiresAt < today();
            return (
              <button className="inventory-card" key={s.ingredientId} onClick={() => setEditing(i)}>
                <span className="eyebrow">{s.location}</span>
                <h3>{i.name}</h3>
                <strong>{quantityLabel(s.quantity, i.unit)}</strong>
                <div>
                  <span>{s.opened ? 'Ouvert' : 'Non signalé ouvert'}</span>
                  {s.expiresAt && (
                    <span className={expired ? 'expired' : ''}>
                      {expired ? 'Date dépassée : ' : 'À vérifier le '}
                      {prettyDate(s.expiresAt, 'long')}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="empty warm">
          <Armchair size={44} />
          <h2>
            {search || location !== 'Tous'
              ? 'Rien ici pour le moment.'
              : 'Vos placards ont aussi de bonnes idées.'}
          </h2>
          <p>
            Renseignez ce que vous avez déjà.
            <br />
            Le générateur en tiendra compte pour les prochaines courses.
          </p>
          <Button onClick={() => setEditing(state.ingredients[0]!)}>Renseigner mes stocks</Button>
        </div>
      )}
      <p className="estimation-note">
        <CircleHelp size={16} /> Un repas planifié ne déduit rien. Confirmez sa préparation pour
        mettre à jour les stocks. Les dates dépassées sont exclues des calculs.
      </p>
      {editing && <StockEditor ingredient={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
function StockEditor({ ingredient, onClose }: { ingredient: Ingredient; onClose: () => void }) {
  const { state, run, busy } = useApp();
  const [id, setId] = useState(ingredient.id);
  const i = state.ingredients.find((i) => i.id === id)!;
  const stock = state.inventory.find((s) => s.ingredientId === id);
  return (
    <Modal title="Un placard à jour" onClose={onClose}>
      <form
        key={id}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(`/inventory/${id}`, 'PUT', {
            quantity: Number(f.get('quantity')),
            unit: i.unit,
            location: String(f.get('location')),
            expiresAt: f.get('expiresAt') || null,
            opened: f.has('opened'),
          })
            .then(onClose)
            .catch(() => {});
        }}
      >
        <label>
          Ingrédient
          <select value={id} onChange={(e) => setId(e.target.value)}>
            {state.ingredients.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Quantité disponible ({i.unit === 'piece' ? 'pièces' : i.unit})
          <input
            name="quantity"
            type="number"
            min="0"
            max="1000000"
            step="0.001"
            defaultValue={stock?.quantity ?? 0}
            required
          />
          <small>Indiquez 0 pour retirer cet ingrédient du stock.</small>
        </label>
        <label>
          Où est-il rangé ?
          <select name="location" defaultValue={stock?.location ?? 'Placard'}>
            {['Réfrigérateur', 'Congélateur', 'Placard', 'Épices et condiments'].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Date à vérifier (facultative)
          <input name="expiresAt" type="date" defaultValue={stock?.expiresAt ?? ''} />
        </label>
        <label className="inline-check">
          <input name="opened" type="checkbox" defaultChecked={stock?.opened ?? false} /> Produit
          déjà ouvert
        </label>
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            Enregistrer le stock
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Recipes() {
  const { state } = useApp();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('Tout');
  const [editor, setEditor] = useState<Recipe | null | false>(false);
  const selected = state.recipes.find((r) => r.id === params.get('recette'));
  const recipes = state.recipes.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'Tout' ||
        (filter === 'Favoris' && r.favorite) ||
        (filter === 'Mes recettes' && r.householdId) ||
        r.tags.includes(filter)),
  );
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">VOTRE CARNET GOURMAND</span>
          <h1>
            Les recettes<span className="serif-dot">.</span>
          </h1>
          <p className="muted">{state.recipes.length} idées pour se régaler sans se compliquer.</p>
        </div>
        <Button onClick={() => setEditor(null)}>
          <Plus size={18} /> Ma recette maison
        </Button>
      </div>
      <div className="toolbar">
        <div className="search">
          <Search size={18} />
          <input
            aria-label="Rechercher une recette"
            placeholder="Une recette, une envie…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="chips">
          {['Tout', 'Végétarien', 'Au four', 'Express', 'Favoris', 'Mes recettes'].map((f) => (
            <button key={f} className={f === filter ? 'active' : ''} onClick={() => setFilter(f)}>
              {f === 'Favoris' && <Heart size={14} />} {f}
            </button>
          ))}
        </div>
      </div>
      <div className="recipe-grid">
        {recipes.map((r) => (
          <RecipeCard key={r.id} recipe={r} onClick={() => setParams({ recette: r.id })} />
        ))}
      </div>
      {!recipes.length && (
        <div className="empty">
          <Search size={32} />
          <h2>Aucune recette avec ces critères.</h2>
          <p>Essayez une autre recherche.</p>
        </div>
      )}
      {selected && (
        <RecipeDetail
          recipe={selected}
          onClose={() => setParams({})}
          onEdit={() => {
            setEditor(selected);
            setParams({});
          }}
        />
      )}
      {editor !== false && <RecipeEditor recipe={editor} onClose={() => setEditor(false)} />}
    </>
  );
}
function RecipeCard({ recipe: r, onClick }: { recipe: Recipe; onClick: () => void }) {
  const { run, busy } = useApp();
  return (
    <article className="recipe-card">
      <button className="recipe-cover" onClick={onClick} aria-label={`Voir ${r.name}`}>
        <RecipeArt recipe={r} />
      </button>
      <button
        className={`favorite ${r.favorite ? 'selected' : ''}`}
        disabled={busy}
        aria-label={r.favorite ? `Retirer ${r.name} des favoris` : `Ajouter ${r.name} aux favoris`}
        onClick={() =>
          void run(`/recipes/${r.id}/favorite`, 'PUT', { favorite: !r.favorite }).catch(() => {})
        }
      >
        <Heart size={19} fill={r.favorite ? 'currentColor' : 'none'} />
      </button>
      <div className="recipe-card-copy">
        <span className="eyebrow">
          {r.vegetarian ? 'VÉGÉTARIEN' : r.main.toLocaleUpperCase('fr')}
        </span>
        <button className="title-button" onClick={onClick}>
          <h3>{r.name}</h3>
        </button>
        <div className="recipe-meta">
          <Clock3 size={14} />
          {r.prepMinutes + r.cookMinutes} min <span>·</span>
          {r.portions} personnes <span>·</span> {r.difficulty}
        </div>
      </div>
    </article>
  );
}
function RecipeDetail({
  recipe: r,
  onClose,
  onEdit,
}: {
  recipe: Recipe;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const { state, run, busy, notify } = useApp();
  r = state.recipes.find((v) => v.id === r.id) ?? r;
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <Modal title={r.name} onClose={onClose} wide>
      <div className="recipe-detail-head">
        <RecipeArt recipe={r} />
        <div>
          <p>{r.description}</p>
          <div className="detail-times">
            <span>
              <Clock3 size={18} />
              <strong>{r.prepMinutes} min</strong> préparation
            </span>
            <span>
              <ChefHat size={18} />
              <strong>{r.cookMinutes} min</strong> cuisson
            </span>
            {r.ovenTemperature && (
              <span>
                <strong>{r.ovenTemperature} °C</strong> four
              </span>
            )}
          </div>
          <p className="muted">
            {r.difficulty} · {r.utensils.join(', ')}
          </p>
          <div className="button-group">
            <Button
              variant="outline compact"
              disabled={busy}
              onClick={() =>
                void run(`/recipes/${r.id}/favorite`, 'PUT', { favorite: !r.favorite })
                  .then(() =>
                    notify(r.favorite ? 'Favori retiré.' : 'Recette ajoutée aux favoris.'),
                  )
                  .catch(() => {})
              }
            >
              <Heart size={16} />
              {r.favorite ? 'Dans les favoris' : 'Ajouter aux favoris'}
            </Button>
            {onEdit && (
              <Button variant="ghost compact" onClick={onEdit}>
                {r.householdId ? 'Modifier' : 'Dupliquer et adapter'}
              </Button>
            )}
          </div>
        </div>
      </div>
      <div className="recipe-detail-columns">
        <section>
          <h3>Dans le panier</h3>
          <p className="muted">Pour {r.portions} personnes</p>
          <ul className="ingredient-list">
            {r.ingredients.map((ri) => {
              const i = state.ingredients.find((i) => i.id === ri.ingredientId)!;
              return (
                <li key={ri.ingredientId}>
                  <span>{i.name}</span>
                  <strong>
                    {ri.quantity} {ri.unit === 'piece' ? 'pièce(s)' : ri.unit}
                  </strong>
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h3>En cuisine</h3>
          <ol className="recipe-steps">
            {r.steps.map((s, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                <p>{s}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <p className="storage-note">
        Conserver jusqu’à {r.storageDays} jour{r.storageDays > 1 ? 's' : ''} au réfrigérateur, après
        refroidissement rapide.{' '}
        {r.batchable
          ? 'Adaptée à plusieurs portions.'
          : 'À préparer de préférence au moment du repas.'}{' '}
        Saisonnalité :{' '}
        {r.seasons.length === 12
          ? 'toute l’année'
          : r.seasons
              .map((m) =>
                new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(
                  new Date(2026, m - 1, 1),
                ),
              )
              .join(', ')}
        .
      </p>
      {r.householdId && onEdit && (
        <div className="delete-area">
          {confirmDelete ? (
            <>
              <p>Supprimer cette recette personnelle ?</p>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  void run(`/recipes/${r.id}`, 'DELETE')
                    .then(onClose)
                    .catch(() => {})
                }
              >
                Confirmer la suppression
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} /> Supprimer ma recette
            </Button>
          )}
        </div>
      )}
    </Modal>
  );
}
function RecipeEditor({ recipe, onClose }: { recipe: Recipe | null; onClose: () => void }) {
  const { state, run, busy } = useApp();
  const [error, setError] = useState<unknown>(null);
  const [items, setItems] = useState(
    recipe?.ingredients ?? [
      { ingredientId: state.ingredients[0]!.id, quantity: 100, unit: state.ingredients[0]!.unit },
    ],
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const input: RecipeInput = {
      name: String(f.get('name')),
      description: String(f.get('description')),
      portions: Number(f.get('portions')),
      prepMinutes: Number(f.get('prep')),
      cookMinutes: Number(f.get('cook')),
      ovenTemperature: f.get('oven') ? Number(f.get('oven')) : null,
      difficulty: 'Facile',
      utensils: String(f.get('utensils'))
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      seasons: recipe?.seasons ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      tags: [
        ...(f.has('vegetarian') ? ['Végétarien'] : []),
        ...(f.get('oven') ? ['Au four'] : []),
        ...(f.has('pleasure') ? ['Plaisir'] : []),
        'Maison',
      ],
      main: String(f.get('main')),
      vegetarian: f.has('vegetarian'),
      pleasure: f.has('pleasure'),
      storageDays: Number(f.get('storage')),
      batchable: f.has('batchable'),
      ingredients: items,
      steps: String(f.get('steps'))
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      await run(
        recipe?.householdId ? `/recipes/${recipe.id}` : '/recipes',
        recipe?.householdId ? 'PUT' : 'POST',
        input,
      );
      onClose();
    } catch (e) {
      setError(e);
    }
  }
  return (
    <Modal
      title={
        recipe?.householdId
          ? 'Modifier ma recette'
          : recipe
            ? 'Une version à votre goût'
            : 'Ma recette maison'
      }
      onClose={onClose}
      wide
    >
      <form onSubmit={(e) => void save(e)}>
        <label>
          Nom
          <input
            name="name"
            defaultValue={recipe ? `${recipe.name}${recipe.householdId ? '' : ' — maison'}` : ''}
            minLength={3}
            maxLength={120}
            required
          />
        </label>
        <label>
          Quelques mots
          <textarea
            name="description"
            defaultValue={recipe?.description ?? ''}
            minLength={5}
            maxLength={800}
            required
          />
        </label>
        <div className="form-grid">
          <label>
            Portions
            <input
              name="portions"
              type="number"
              min="1"
              max="12"
              defaultValue={recipe?.portions ?? 2}
              required
            />
          </label>
          <label>
            Préparation (min)
            <input
              name="prep"
              type="number"
              min="1"
              max="180"
              defaultValue={recipe?.prepMinutes ?? 10}
              required
            />
          </label>
          <label>
            Cuisson (min)
            <input
              name="cook"
              type="number"
              min="0"
              max="600"
              defaultValue={recipe?.cookMinutes ?? 20}
              required
            />
          </label>
          <label>
            Four (°C, facultatif)
            <input
              name="oven"
              type="number"
              min="50"
              max="300"
              defaultValue={recipe?.ovenTemperature ?? ''}
            />
          </label>
          <label>
            Ingrédient principal
            <input name="main" defaultValue={recipe?.main ?? ''} required maxLength={60} />
          </label>
          <label>
            Conservation (jours)
            <input
              name="storage"
              type="number"
              min="0"
              max="5"
              defaultValue={recipe?.storageDays ?? 2}
              required
            />
          </label>
        </div>
        <label>
          Ustensiles (séparés par une virgule)
          <input
            name="utensils"
            defaultValue={recipe?.utensils.join(', ') ?? 'Poêle, Couteau'}
            required
          />
        </label>
        <div className="checkbox-row">
          <label>
            <input name="vegetarian" type="checkbox" defaultChecked={recipe?.vegetarian ?? true} />{' '}
            Végétarien
          </label>
          <label>
            <input name="pleasure" type="checkbox" defaultChecked={recipe?.pleasure ?? false} />{' '}
            Repas plaisir
          </label>
          <label>
            <input name="batchable" type="checkbox" defaultChecked={recipe?.batchable ?? true} />{' '}
            Plusieurs portions possibles
          </label>
        </div>
        <h3>Les ingrédients</h3>
        {items.map((item, index) => (
          <div className="ingredient-editor" key={index}>
            <select
              aria-label={`Ingrédient ${index + 1}`}
              value={item.ingredientId}
              onChange={(e) =>
                setItems(
                  items.map((v, j) =>
                    j === index
                      ? {
                          ...v,
                          ingredientId: e.target.value,
                          unit: state.ingredients.find((i) => i.id === e.target.value)!.unit,
                        }
                      : v,
                  ),
                )
              }
            >
              {state.ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <input
              aria-label={`Quantité ${index + 1}`}
              type="number"
              min="0.001"
              max="100000"
              step="0.001"
              value={item.quantity}
              required
              onChange={(e) =>
                setItems(
                  items.map((v, j) =>
                    j === index ? { ...v, quantity: Number(e.target.value) } : v,
                  ),
                )
              }
            />
            <span>{item.unit}</span>
            <IconButton
              label="Retirer cet ingrédient"
              disabled={items.length === 1}
              onClick={() => setItems(items.filter((_, j) => j !== index))}
            >
              <Minus size={16} />
            </IconButton>
          </div>
        ))}
        <Button
          variant="ghost"
          onClick={() =>
            setItems([
              ...items,
              {
                ingredientId: state.ingredients[0]!.id,
                quantity: 100,
                unit: state.ingredients[0]!.unit,
              },
            ])
          }
        >
          <Plus size={16} /> Ajouter un ingrédient
        </Button>
        <label>
          Étapes (une par ligne)
          <textarea name="steps" rows={8} defaultValue={recipe?.steps.join('\n') ?? ''} required />
        </label>
        <ErrorText error={error} />
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            Enregistrer ma recette
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Preferences() {
  const { state, run, busy, notify } = useApp();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [priceSearch, setPriceSearch] = useState('');
  const [editPrice, setEditPrice] = useState<string | null>(null);
  const product = state.products.find((p) => p.id === editPrice);
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">UNE TABLE QUI VOUS RESSEMBLE</span>
          <h1>
            Notre foyer<span className="serif-dot">.</span>
          </h1>
          <p className="muted">Les comptes et les prix de votre quotidien.</p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void api('/logout', 'POST').then(async () => {
              client.clear();
              navigate('/');
              await client.invalidateQueries();
            })
          }
        >
          <LogOut size={17} /> Se déconnecter
        </Button>
      </div>
      <div className="settings-columns">
        <section className="settings-card">
          <h2>À deux, c’est mieux.</h2>
          {state.members.map((m) => (
            <div className="member" key={m.id}>
              <span className="avatar">{m.name.slice(0, 1).toUpperCase()}</span>
              <div>
                <strong>{m.name}</strong>
                <small>{m.email}</small>
              </div>
            </div>
          ))}
          {state.members.length < 2 && (
            <>
              <h3>Ajouter la deuxième personne</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const form = e.currentTarget;
                  void run('/members', 'POST', {
                    name: String(f.get('name')),
                    email: String(f.get('email')),
                    password: String(f.get('password')),
                  })
                    .then(() => {
                      form.reset();
                      notify('Le deuxième compte est prêt.');
                    })
                    .catch(() => {});
                }}
              >
                <label>
                  Prénom
                  <input name="name" required maxLength={100} />
                </label>
                <label>
                  Adresse e-mail
                  <input name="email" type="email" required />
                </label>
                <label>
                  Mot de passe
                  <input
                    name="password"
                    aria-label="Mot de passe"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                  <small>12 caractères minimum.</small>
                </label>
                <Button type="submit" disabled={busy}>
                  Créer le deuxième compte
                </Button>
              </form>
            </>
          )}
        </section>
        <section className="settings-card">
          <h2>Vos prix, vos repères.</h2>
          <p className="muted">
            Les estimations de départ ne sont associées à aucune enseigne. Saisissez vos prix pour
            affiner les prochains paniers.
          </p>
          <div className="search">
            <Search size={18} />
            <input
              value={priceSearch}
              onChange={(e) => setPriceSearch(e.target.value)}
              placeholder="Rechercher un produit"
              aria-label="Rechercher un prix"
            />
          </div>
          <div className="price-list">
            {state.products
              .filter((p) => p.name.toLowerCase().includes(priceSearch.toLowerCase()))
              .map((p) => {
                const i = state.ingredients.find((i) => i.id === p.ingredientId)!;
                return (
                  <button key={p.id} onClick={() => setEditPrice(p.id)}>
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        {quantityLabel(p.packQuantity, i.unit)} ·{' '}
                        {p.source === 'estimate' ? 'Estimation' : 'Prix saisi'} ·{' '}
                        {p.observedAt.slice(0, 10)}
                      </small>
                    </span>
                    <strong>{p.priceCents === null ? 'Inconnu' : euro(p.priceCents)}</strong>
                  </button>
                );
              })}
          </div>
        </section>
      </div>
      {product && (
        <Modal title={`Prix · ${product.name}`} onClose={() => setEditPrice(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(`/prices/${product.id}`, 'PUT', {
                priceCents: Math.round(Number(f.get('price')) * 100),
              })
                .then(() => setEditPrice(null))
                .catch(() => {});
            }}
          >
            <label>
              Prix du paquet (€)
              <input
                type="number"
                name="price"
                min="0"
                max="10000"
                step="0.01"
                defaultValue={(product.priceCents ?? 0) / 100}
                required
              />
            </label>
            <div className="modal-actions">
              <Button type="submit" disabled={busy}>
                Enregistrer le prix
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
