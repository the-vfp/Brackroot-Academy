import HabitChecklist from './HabitChecklist.jsx';

// Tend is the habits page. (It used to carry a Tasks sub-page as well; to-dos
// live in Brackroot Desk now, so that was taken out in December 2026. Old task
// records stay in the database and still show in Insights history.)
// `highlight` ({ habit?, at }) comes from a reminder deep link / the Hearth's
// "Go →": it flashes the habit's row.
export default function TendView({ highlight = null }) {
  return <HabitChecklist highlightId={highlight?.habit} highlightKey={highlight?.at} />;
}
