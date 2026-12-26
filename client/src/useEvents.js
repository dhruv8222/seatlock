import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './context/AuthContext.jsx';
import { forgetUniversity, getChosenUniversity, viewerUniversity } from './universityChoice.js';

// Upcoming published events of the viewer's university, soonest first.
// For a visitor with no university chosen, `university` is null and the
// page shows the picker; `setChosen` is what the picker calls.
export function useUpcomingEvents() {
  const { user, loading } = useAuth();
  const [chosen, setChosen] = useState(getChosenUniversity);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const university = user ? viewerUniversity(user) : chosen;

  useEffect(() => {
    if (loading || !university) return;
    let stale = false;
    setEvents(null);
    setError('');
    api('/events')
      .then((data) => !stale && setEvents(data.events))
      .catch((err) => {
        if (stale) return;
        // The saved choice no longer exists on the server: ask again.
        if (err.data?.reason === 'no_university') {
          forgetUniversity();
          setChosen(null);
        } else {
          setError(err.message);
        }
      });
    return () => {
      stale = true;
    };
  }, [loading, user?.id, university?.shortCode]);

  function changeUniversity() {
    forgetUniversity();
    setChosen(null);
  }

  return { user, loading, university, events, error, setChosen, changeUniversity };
}
