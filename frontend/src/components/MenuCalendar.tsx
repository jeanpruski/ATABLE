import { useRef, useState, type ReactNode } from 'react';
import { CalendarDays, GripVertical } from 'lucide-react';
import {
  DragDropProvider,
  DragOverlay,
  useDraggable,
  useDroppable,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/react';
import { RestrictToWindow } from '@dnd-kit/dom/modifiers';
import {
  Accessibility,
  KeyboardSensor,
  PointerActivationConstraints,
  PointerSensor,
} from '@dnd-kit/dom';
import { shiftISODate, type Meal, type MealDestination } from '@atable/shared';

function monday(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftISODate(date, -((day + 6) % 7));
}
const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdayFormatter = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });
const labelFor = ({ date, kind }: MealDestination) =>
  `${dateFormatter.format(new Date(`${date}T12:00:00Z`))}, ${kind === 'lunch' ? 'déjeuner' : 'dîner'}`;
const sensors = [
  PointerSensor.configure({
    activationConstraints: (event) =>
      event.pointerType === 'touch'
        ? [new PointerActivationConstraints.Delay({ value: 250, tolerance: 8 })]
        : [new PointerActivationConstraints.Distance({ value: 6 })],
  }),
  KeyboardSensor,
];

function DraggableMeal({
  meal,
  name,
  busy,
  children,
}: {
  meal: Meal;
  name: string;
  busy: boolean;
  children: ReactNode;
}) {
  const disabled = busy || meal.cooked;
  const { ref, handleRef, isDragging } = useDraggable({
    id: meal.id,
    type: 'meal',
    data: { meal, name },
    disabled,
  });
  return (
    <div
      ref={ref}
      className={`calendar-draggable ${isDragging ? 'is-dragging' : ''}`}
      data-meal-id={meal.id}
    >
      {!meal.cooked && (
        <button
          ref={handleRef}
          type="button"
          className="meal-drag-handle"
          aria-label={`Glisser le repas : ${name}`}
          aria-describedby="calendar-dnd-help"
          disabled={disabled}
          title="Glisser pour déplacer"
        >
          <GripVertical size={18} />
        </button>
      )}
      {children}
    </div>
  );
}
function CalendarSlot({
  date,
  kind,
  meal,
  busy,
  mealName,
  renderMeal,
}: {
  date: string;
  kind: Meal['kind'];
  meal: Meal | undefined;
  busy: boolean;
  mealName: (meal: Meal) => string;
  renderMeal: (meal: Meal) => ReactNode;
}) {
  const label = labelFor({ date, kind });
  const { ref, isDropTarget } = useDroppable({
    id: `slot-${date}-${kind}`,
    accept: 'meal',
    disabled: busy || !!meal?.cooked,
    data: { date, kind, label },
  });
  return (
    <div
      ref={ref}
      className={`calendar-slot ${isDropTarget ? 'is-drop-target' : ''} ${meal?.cooked ? 'drop-disabled' : ''}`}
      data-date={date}
      data-kind={kind}
      aria-label={`Créneau du ${label}`}
    >
      <span className="calendar-slot-label">{kind === 'lunch' ? 'Déjeuner' : 'Dîner'}</span>
      {meal ? (
        <DraggableMeal meal={meal} name={mealName(meal)} busy={busy}>
          {renderMeal(meal)}
        </DraggableMeal>
      ) : (
        <div className="calendar-empty">
          <span>{isDropTarget ? 'Déplacer ici' : 'Créneau libre'}</span>
        </div>
      )}
      {isDropTarget && (
        <span className="drop-target-note" aria-hidden="true">
          {meal ? 'Échanger ces repas' : 'Déplacer ici'}
        </span>
      )}
    </div>
  );
}
export function MenuCalendar({
  meals,
  renderMeal,
  onMove,
  mealName,
  busy,
}: {
  meals: Meal[];
  renderMeal: (meal: Meal) => ReactNode;
  onMove: (meal: Meal, to: MealDestination) => void;
  mealName: (meal: Meal) => string;
  busy: boolean;
}) {
  const dates = meals.map((meal) => meal.date).sort();
  const firstDate = dates[0]!;
  const lastDate = dates.at(-1)!;
  const firstWeek = monday(firstDate),
    lastWeek = monday(lastDate);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
  const currentWeek = monday(today);
  const todayInPlan = currentWeek >= firstWeek && currentWeek <= lastWeek;
  const defaultWeek = todayInPlan ? currentWeek : firstWeek;
  const [selectedWeek, setSelectedWeek] = useState(defaultWeek);
  const [showEmptyDays, setShowEmptyDays] = useState(false);
  const [dragging, setDragging] = useState(false);
  const snapshot = useRef<Meal | null>(null);
  const week = selectedWeek < firstWeek || selectedWeek > lastWeek ? defaultWeek : selectedWeek;
  const days = Array.from({ length: 7 }, (_, index) => shiftISODate(week, index));
  const weekLabel = dateFormatter.formatRange(
    new Date(`${week}T12:00:00Z`),
    new Date(`${days[6]}T12:00:00Z`),
  );
  return (
    <DragDropProvider
      sensors={sensors}
      modifiers={[RestrictToWindow]}
      plugins={(defaults) => [
        ...defaults.filter((plugin) => plugin !== Accessibility),
        Accessibility.configure({
          screenReaderInstructions: {
            draggable:
              'Pour déplacer ce repas, appuyez sur Espace ou Entrée, utilisez les flèches pour choisir un créneau, puis validez avec Espace ou Entrée. Échap annule. Le bouton Déplacer permet aussi de choisir une date.',
          },
          announcements: {
            dragstart: ({ operation }: DragStartEvent) =>
              `${String(operation.source?.data.name ?? 'Repas')} sélectionné. Choisissez un créneau.`,
            dragover: ({ operation }: DragOverEvent) =>
              operation.target
                ? `Destination : ${String(operation.target.data.label ?? 'créneau')}.`
                : undefined,
            dragend: (event: DragEndEvent) =>
              event.canceled
                ? 'Déplacement annulé.'
                : event.operation.target
                  ? 'Destination choisie. Enregistrement du déplacement.'
                  : 'Aucun créneau choisi. Déplacement annulé.',
          },
        }),
      ]}
      onDragStart={(event) => {
        snapshot.current = (event.operation.source?.data.meal as Meal) ?? null;
        setDragging(true);
      }}
      onDragEnd={(event) => {
        const source = snapshot.current;
        snapshot.current = null;
        setDragging(false);
        if (event.canceled || !source) return;
        const data = event.operation.target?.data;
        if (
          data &&
          typeof data.date === 'string' &&
          (data.kind === 'lunch' || data.kind === 'dinner')
        )
          onMove(source, { date: data.date, kind: data.kind });
      }}
    >
      <section
        className={`menu-calendar ${showEmptyDays ? 'show-empty-days' : ''} ${dragging ? 'drag-active' : ''}`}
        aria-label="Calendrier des menus"
        aria-busy={busy}
      >
        <header className="calendar-toolbar">
          <div className="calendar-week-title">
            <CalendarDays size={20} />
            <h2 aria-live="polite">{weekLabel}</h2>
          </div>
          <div className="calendar-pagination">
            <button
              type="button"
              className="calendar-jump"
              onClick={() => setSelectedWeek(defaultWeek)}
              disabled={week === defaultWeek || dragging}
            >
              {todayInPlan ? 'Cette semaine' : 'Début du menu'}
            </button>
            <div className="calendar-step-buttons">
              <button
                type="button"
                aria-label="Semaine précédente"
                onClick={() => setSelectedWeek(shiftISODate(week, -7))}
                disabled={week <= firstWeek || dragging}
              >
                Précédente
              </button>
              <button
                type="button"
                aria-label="Semaine suivante"
                onClick={() => setSelectedWeek(shiftISODate(week, 7))}
                disabled={week >= lastWeek || dragging}
              >
                Suivante
              </button>
            </div>
          </div>
        </header>
        <button
          type="button"
          className="calendar-free-toggle"
          aria-pressed={showEmptyDays}
          onClick={() => setShowEmptyDays(!showEmptyDays)}
        >
          {showEmptyDays ? 'Masquer les jours hors menu' : 'Afficher les jours libres'}
        </button>
        <div className="calendar-grid">
          {days.map((date) => {
            const outside = date < firstDate || date > lastDate,
              isToday = date === today,
              value = new Date(`${date}T12:00:00Z`);
            return (
              <section
                className={`calendar-day ${outside ? 'outside-plan' : ''} ${isToday ? 'is-today' : ''}`}
                key={date}
                aria-labelledby={`calendar-day-${date}`}
              >
                <header className="calendar-day-header">
                  <h3 id={`calendar-day-${date}`}>
                    <span>{weekdayFormatter.format(value)}</span>
                    <time dateTime={date} aria-current={isToday ? 'date' : undefined}>
                      {value.getUTCDate()}
                    </time>
                  </h3>
                  {isToday && <span className="calendar-today">Aujourd’hui</span>}
                </header>
                <div className="calendar-day-meals has-both-meals">
                  {(['lunch', 'dinner'] as const).map((kind) => (
                    <CalendarSlot
                      key={kind}
                      date={date}
                      kind={kind}
                      meal={meals.find((meal) => meal.date === date && meal.kind === kind)}
                      busy={busy}
                      mealName={mealName}
                      renderMeal={renderMeal}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        <p className="calendar-caption" id="calendar-dnd-help">
          Glissez un repas par sa poignée pour déplacer ou échanger. Sur mobile, maintenez la
          poignée un instant. Au clavier : Espace, flèches, puis Entrée ; Échap annule. Le bouton «
          Déplacer » permet de choisir une autre date ou semaine.
        </p>
      </section>
      <DragOverlay dropAnimation={null}>
        {(source) => (
          <div className="meal-drag-overlay">
            <GripVertical size={19} />
            <strong>{String(source.data.name ?? 'Repas')}</strong>
            <span>Déposer sur un créneau</span>
          </div>
        )}
      </DragOverlay>
    </DragDropProvider>
  );
}
