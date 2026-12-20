// Eatch picks a movie and a restaurant for tonight.
//
// Data sources (all free, no sign-up or API key):
// - Movies: Cinemeta (the catalog behind the Stremio app), with The Movie Database as a backup.
// - Restaurants: OpenStreetMap. Nominatim finds the city, Overpass finds restaurants near it.

var GEOCODE_URL = 'https://nominatim.openstreetmap.org/search';
var OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
var CINEMETA_URL = 'https://v3-cinemeta.strem.io/catalog/movie/top';
var TMDB_URL = 'https://api.themoviedb.org/3/discover/movie?api_key=b67aeeb26d6866b85c4c2077bf8bbfc0&language=en-US&sort_by=popularity.desc&vote_count.gte=200';
var REQUEST_TIMEOUT_MS = 12000; // give up on a slow service instead of loading forever
var OVERPASS_TIMEOUT_MS = 30000;
var METERS_PER_MILE = 1609.34;
var RADIUS_OPTIONS = [1, 3, 5, 10, 25];
var DEFAULT_RADIUS = 5;
var RECENT_LIMIT = 12; // don't repeat a pick until this many others have been shown

// [Cinemeta genre name, TMDB genre id]
var GENRES = [
  ['Comedy', 35], ['Action', 28], ['Drama', 18], ['Horror', 27], ['Romance', 10749],
  ['Animation', 16], ['Sci-Fi', 878], ['Thriller', 53], ['Family', 10751]
];

var MAP_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
var PHONE_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>';
var EXTERNAL_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

var state = {
  location: null, // { city, radiusMiles, lat, lon, label }
  genre: '',
  cuisine: '',
  movies: {}, // genre -> list of movies, loaded once per visit
  places: null, // restaurants near state.location
  movie: null,
  place: null,
  kept: { movie: false, place: false },
  recent: { movie: [], place: [] },
  loading: { movie: false, place: false }
};
var cityLocations = {}; // city name -> { lat, lon, label }, so each city is looked up once

var welcome = document.getElementById('welcome');
var plan = document.getElementById('plan');
var planTitle = document.getElementById('planTitle');
var btnLocation = document.getElementById('btnLocation');
var locationLabel = document.getElementById('locationLabel');
var dialog = document.getElementById('locationDialog');
var genreSelect = document.getElementById('genreSelect');
var cuisineSelect = document.getElementById('cuisineSelect');
var movieSlot = document.getElementById('movieSlot');
var placeSlot = document.getElementById('placeSlot');
var movieBody = document.getElementById('movieBody');
var placeBody = document.getElementById('placeBody');
var btnShuffle = document.getElementById('btnShuffle');
var shuffleText = document.getElementById('shuffleText');
var btnShare = document.getElementById('btnShare');
var statusMessage = document.getElementById('statusMessage');
var keepButtons = {
  movie: document.querySelector('.keep-btn[data-slot="movie"]'),
  place: document.querySelector('.keep-btn[data-slot="place"]')
};
var toastTimer;

init();

// ---------- Setup ----------

function init() {
  document.querySelectorAll('[data-radius]').forEach(buildRadiusControl);

  genreSelect.append(new Option('Any genre', ''));
  GENRES.forEach(function (genre) { genreSelect.append(new Option(genre[0], genre[0])); });

  setupLocationForm(document.getElementById('welcomeForm'));
  setupLocationForm(document.getElementById('dialogForm'));

  btnLocation.addEventListener('click', openLocationDialog);
  document.getElementById('btnCloseDialog').addEventListener('click', function () { dialog.close(); });
  // close when the backdrop is clicked
  dialog.addEventListener('click', function (event) {
    if (event.target === dialog) dialog.close();
  });

  btnShuffle.addEventListener('click', shuffle);
  btnShare.addEventListener('click', sharePlan);
  keepButtons.movie.addEventListener('click', function () { toggleKeep('movie'); });
  keepButtons.place.addEventListener('click', function () { toggleKeep('place'); });

  genreSelect.addEventListener('change', function () {
    state.genre = genreSelect.value;
    setKept('movie', false);
    loadMovie();
  });
  cuisineSelect.addEventListener('change', function () {
    state.cuisine = cuisineSelect.value;
    setKept('place', false);
    pickPlace();
    if (state.place) announce('New restaurant: ' + state.place.name + '.');
  });

  // Space shuffles, like Coolors, when focus isn't on a control
  document.addEventListener('keydown', function (event) {
    if (event.key !== ' ' || plan.hidden || dialog.open) return;
    if (event.target.closest('button, a, input, select, textarea, iframe, [contenteditable]')) return;
    event.preventDefault();
    if (!btnShuffle.disabled) shuffle();
  });

  // returning visitors go straight to a new plan
  var saved = loadSaved();
  setRadius(saved.radiusMiles);
  if (saved.city) {
    document.querySelectorAll('input[name="city"]').forEach(function (input) { input.value = saved.city; });
    startPlan(saved.city, saved.radiusMiles);
  }
}

function buildRadiusControl(container, index) {
  RADIUS_OPTIONS.forEach(function (miles) {
    var id = 'radius' + index + '-' + miles;
    var input = el('input');
    input.type = 'radio';
    input.name = 'radius';
    input.id = id;
    input.value = miles;
    var label = el('label', null, miles + ' mi');
    label.htmlFor = id;
    container.append(input, label);
  });
}

// selects the radius option closest to `miles` in every form
function setRadius(miles) {
  var closest = RADIUS_OPTIONS.reduce(function (best, option) {
    return Math.abs(option - miles) < Math.abs(best - miles) ? option : best;
  });
  document.querySelectorAll('input[name="radius"][value="' + closest + '"]').forEach(function (input) {
    input.checked = true;
  });
}

function loadSaved() {
  try {
    return {
      city: localStorage.getItem('eatchCity') || '',
      radiusMiles: Number(localStorage.getItem('eatchRadius')) || DEFAULT_RADIUS
    };
  } catch (e) {
    return { city: '', radiusMiles: DEFAULT_RADIUS };
  }
}

function save(city, radiusMiles) {
  try {
    localStorage.setItem('eatchCity', city);
    localStorage.setItem('eatchRadius', radiusMiles);
  } catch (e) { }
}

// ---------- Location ----------

function setupLocationForm(form) {
  var input = form.elements.city;
  var error = document.getElementById(input.getAttribute('aria-describedby'));
  var submit = form.querySelector('[type="submit"]');
  var submitText = submit.textContent;

  function setError(message) {
    error.textContent = message;
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  // clear the error as soon as the visitor starts fixing it
  input.addEventListener('input', function () {
    if (input.getAttribute('aria-invalid') === 'true') setError('');
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var city = input.value.trim();
    var checked = form.querySelector('input[name="radius"]:checked');
    var radiusMiles = checked ? Number(checked.value) : DEFAULT_RADIUS;

    if (!city) {
      setError('Enter a city, like "Irvine, CA".');
      input.focus();
      return;
    }
    setError('');
    submit.disabled = true;
    submit.textContent = 'Finding ' + city + '…';

    // find the city before leaving the form, so a typo can be fixed right here
    findCity(city).then(function (location) {
      submit.disabled = false;
      submit.textContent = submitText;
      if (dialog.open) dialog.close();
      startPlan(city, radiusMiles, location);
    }, function (reason) {
      submit.disabled = false;
      submit.textContent = submitText;
      setError(reason === 'not-found'
        ? 'We couldn\'t find "' + city + '". Check the spelling or add the state, like "Irvine, CA".'
        : "The map service didn't respond. Check your connection and try again.");
      input.focus();
    });
  });
}

function openLocationDialog() {
  var input = document.getElementById('dialogCity');
  if (state.location) {
    input.value = state.location.city;
    setRadius(state.location.radiusMiles);
  }
  dialog.showModal();
  input.select();
}

// Shows the plan for a city. `location` is passed when the city was already looked up.
function startPlan(city, radiusMiles, location) {
  var needsMovie = !state.movie && !state.loading.movie;
  state.location = { city: city, radiusMiles: radiusMiles };
  state.places = null;
  state.place = null;
  state.cuisine = '';
  setKept('place', false);
  save(city, radiusMiles);

  locationLabel.textContent = city + ' · ' + radiusMiles + ' mi';
  btnLocation.hidden = false;
  welcome.hidden = true;
  plan.hidden = false;
  document.body.classList.add('has-plan');
  planTitle.textContent = 'Tonight in ' + city;
  planTitle.focus({ preventScroll: true });
  window.scrollTo(0, 0);

  if (needsMovie) loadMovie();
  loadPlaces(location);
}

// ---------- Movies ----------

function loadMovie() {
  var genre = state.genre;
  setLoading('movie', true);
  getMovies(genre).then(function (list) {
    if (genre !== state.genre) return; // the visitor picked another genre meanwhile
    setLoading('movie', false);
    pickMovie(list);
    announce('Watch ' + state.movie.title + '.');
  }, function (error) {
    if (genre !== state.genre) return;
    console.log('Movie error:', error);
    setLoading('movie', false);
    state.movie = null;
    showMessage(movieBody, "Couldn't load a movie",
      "The movie services didn't respond. Check your connection and try again.",
      'Try again', loadMovie);
    updateControls();
  });
}

// Resolves with a list of { title, year, rating, overview, poster, link, linkLabel }:
// Cinemeta first, then TMDB as a backup.
function getMovies(genre) {
  if (state.movies[genre]) return Promise.resolve(state.movies[genre]);

  function usable(list) {
    list = list.filter(function (movie) { return movie.title && movie.poster; });
    if (!list.length) throw new Error('No movies');
    state.movies[genre] = list;
    return list;
  }

  // start at a random page for variety; genre lists are shorter
  var skip = 50 * Math.floor(Math.random() * (genre ? 2 : 4));
  var extras = [genre ? 'genre=' + encodeURIComponent(genre) : '', skip ? 'skip=' + skip : ''].filter(Boolean).join('&');
  var cinemeta = CINEMETA_URL + (extras ? '/' + extras : '') + '.json';

  return getJson(cinemeta)
    .then(function (data) { return usable((data.metas || []).map(fromCinemeta)); })
    .catch(function (error) {
      console.log('Cinemeta error:', error);
      var tmdbGenre = GENRES.filter(function (g) { return g[0] === genre; })[0];
      var url = TMDB_URL + '&page=' + (1 + Math.floor(Math.random() * 5)) + (tmdbGenre ? '&with_genres=' + tmdbGenre[1] : '');
      return getJson(url).then(function (data) { return usable((data.results || []).map(fromTmdb)); });
    });
}

function fromCinemeta(meta) {
  var imdbId = meta.imdb_id || meta.id || '';
  if (!/^tt\d+$/.test(imdbId)) imdbId = '';
  return {
    title: meta.name,
    year: String(meta.releaseInfo || meta.year || '').slice(0, 4),
    rating: Number(meta.imdbRating) || null,
    overview: meta.description || '',
    poster: meta.poster || (imdbId ? 'https://images.metahub.space/poster/medium/' + imdbId + '/img' : ''),
    link: imdbId ? 'https://www.imdb.com/title/' + imdbId + '/' : null,
    linkLabel: 'IMDb'
  };
}

function fromTmdb(movie) {
  return {
    title: movie.title,
    year: (movie.release_date || '').slice(0, 4),
    rating: movie.vote_average || null,
    overview: movie.overview || '',
    poster: movie.poster_path ? 'https://image.tmdb.org/t/p/w342' + movie.poster_path : '',
    link: 'https://www.themoviedb.org/movie/' + movie.id,
    linkLabel: 'TMDB'
  };
}

function pickMovie(list) {
  list = list || state.movies[state.genre];
  if (!list || !list.length) return;
  state.movie = pickFresh(list, 'movie', function (movie) { return movie.title; });
  renderMovie(state.movie);
  updateControls();
}

function renderMovie(movie) {
  var body = el('div', 'movie');

  var posterWrap = el('div', 'poster');
  var poster = el('img');
  poster.src = movie.poster;
  poster.alt = '';
  poster.width = 342;
  poster.height = 513;
  // if the poster can't load, show the title on a plain panel instead of a broken image
  poster.onerror = function () {
    var fallback = el('span', 'poster-fallback', movie.title);
    fallback.setAttribute('aria-hidden', 'true');
    poster.replaceWith(fallback);
  };
  posterWrap.append(poster);

  var info = el('div', 'info');
  info.append(el('h3', 'pick-title', movie.title));
  var meta = [movie.year, movie.rating ? '★ ' + movie.rating.toFixed(1) : ''].filter(Boolean);
  if (meta.length) info.append(el('p', 'pick-meta', meta.join(' · ')));
  if (movie.overview) info.append(el('p', 'pick-text', movie.overview));
  if (movie.link) {
    var actions = el('div', 'actions');
    actions.append(linkButton('Details on ' + movie.linkLabel, movie.link, 'btn-secondary', EXTERNAL_ICON));
    info.append(actions);
  }

  body.append(posterWrap, info);
  swapContent(movieBody, body);
}

// ---------- Restaurants ----------

function loadPlaces(knownLocation) {
  var location = state.location;
  setLoading('place', true);
  cuisineSelect.disabled = true;

  var found = knownLocation ? Promise.resolve(knownLocation) : findCity(location.city);
  found.then(function (city) {
    location.lat = city.lat;
    location.lon = city.lon;
    location.label = city.label;
    return getPlaces(location);
  }).then(function (places) {
    if (location !== state.location) return; // the visitor changed location meanwhile
    setLoading('place', false);
    if (!places.length) {
      showMessage(placeBody, 'No restaurants found',
        "We couldn't find restaurants within " + location.radiusMiles + ' mi of ' + location.city + '. Try a bigger distance.',
        'Change distance', openLocationDialog);
      updateControls();
      return;
    }
    state.places = places;
    buildCuisineOptions(places);
    pickPlace();
    announce('Eat at ' + state.place.name + '.');
  }).catch(function (reason) {
    if (location !== state.location) return;
    console.log('Restaurant error:', reason);
    setLoading('place', false);
    if (reason === 'not-found') {
      showMessage(placeBody, "We couldn't find that city",
        'Check the spelling of "' + location.city + '", or add the state, like "Irvine, CA".',
        'Change location', openLocationDialog);
    } else {
      showMessage(placeBody, "Couldn't load restaurants",
        'The restaurant service is busy right now. Wait a moment, then try again.',
        'Try again', function () { loadPlaces(); });
    }
    updateControls();
  });
}

// Looks up a city on OpenStreetMap. Resolves with { lat, lon, label },
// or rejects with 'not-found' or 'error'.
function findCity(city) {
  var key = city.toLowerCase();
  if (cityLocations[key]) return Promise.resolve(cityLocations[key]);
  var url = GEOCODE_URL + '?' + new URLSearchParams({ q: city, format: 'jsonv2', limit: 1 });
  return getJson(url).then(function (found) {
    if (!found || !found.length) throw 'not-found';
    cityLocations[key] = { lat: Number(found[0].lat), lon: Number(found[0].lon), label: found[0].name || city };
    return cityLocations[key];
  }, function (error) {
    console.log('Nominatim error:', error);
    throw 'error';
  });
}

function getPlaces(location) {
  var query = '[out:json][timeout:25];' +
    'nwr["amenity"="restaurant"]["name"](around:' + Math.round(location.radiusMiles * METERS_PER_MILE) + ',' + location.lat + ',' + location.lon + ');' +
    'out center tags 300;';
  return getJson(OVERPASS_URL, { method: 'POST', body: new URLSearchParams({ data: query }) }, OVERPASS_TIMEOUT_MS)
    .then(function (data) {
      return (data.elements || []).map(function (element) {
        var tags = element.tags || {};
        var lat = element.lat !== undefined ? element.lat : element.center && element.center.lat;
        var lon = element.lon !== undefined ? element.lon : element.center && element.center.lon;
        return {
          name: tags.name,
          cuisines: (tags.cuisine || '').toLowerCase().split(/[;,]\s*/).filter(Boolean),
          address: getAddress(tags),
          hours: tags.opening_hours || '',
          phone: tags.phone || tags['contact:phone'] || '',
          website: tags.website || tags['contact:website'] || '',
          lat: lat,
          lon: lon,
          distanceMiles: lat !== undefined ? milesBetween(location.lat, location.lon, lat, lon) : null
        };
      });
    });
}

// Fills the cuisine filter with the cuisines that are actually nearby, most common first
function buildCuisineOptions(places) {
  var counts = {};
  places.forEach(function (place) {
    place.cuisines.forEach(function (cuisine) { counts[cuisine] = (counts[cuisine] || 0) + 1; });
  });
  var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 12);

  cuisineSelect.innerHTML = '';
  cuisineSelect.append(new Option('Any cuisine (' + places.length + ')', ''));
  top.forEach(function (cuisine) {
    cuisineSelect.append(new Option(formatCuisine(cuisine) + ' (' + counts[cuisine] + ')', cuisine));
  });
  cuisineSelect.value = '';
  state.cuisine = '';
  cuisineSelect.disabled = top.length === 0;
}

function pickPlace() {
  if (!state.places) return;
  var cuisine = state.cuisine;
  var list = cuisine ? state.places.filter(function (place) { return place.cuisines.indexOf(cuisine) !== -1; }) : state.places;
  state.place = pickFresh(list, 'place', function (place) { return place.name + place.lat; });
  renderPlace(state.place);
  updateControls();
}

function renderPlace(place) {
  var body = el('div', 'place');

  var info = el('div', 'info');
  info.append(el('h3', 'pick-title', place.name));
  var meta = [];
  if (typeof place.distanceMiles === 'number') {
    meta.push(place.distanceMiles < 0.1 ? 'Under 0.1 mi away' : place.distanceMiles.toFixed(1) + ' mi away');
  }
  if (place.cuisines.length) meta.push(place.cuisines.slice(0, 2).map(formatCuisine).join(', '));
  if (meta.length) info.append(el('p', 'pick-meta', meta.join(' · ')));

  var details = el('dl', 'details');
  if (place.address) addDetail(details, 'Address', place.address);
  if (place.hours) addDetail(details, 'Hours', place.hours.replace(/;\s*/g, '; '));
  if (details.childNodes.length) info.append(details);
  body.append(info);

  if (place.lat !== undefined) {
    var d = 0.006;
    var map = el('iframe', 'map');
    map.title = 'Map of ' + place.name;
    map.loading = 'lazy';
    map.tabIndex = -1;
    map.src = 'https://www.openstreetmap.org/export/embed.html?' + new URLSearchParams({
      bbox: [place.lon - d, place.lat - d * 0.6, place.lon + d, place.lat + d * 0.6].join(','),
      layer: 'mapnik',
      marker: place.lat + ',' + place.lon
    });
    body.append(map);
  }

  var actions = el('div', 'actions');
  var query = place.name + ', ' + (place.address || state.location.city);
  actions.append(linkButton('Directions', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query), 'btn-primary', MAP_ICON));
  if (place.phone) {
    actions.append(linkButton('Call', 'tel:' + place.phone.replace(/[^\d+]/g, ''), 'btn-secondary', PHONE_ICON, true));
  }
  if (place.website && /^https?:\/\//.test(place.website)) {
    actions.append(linkButton('Website', place.website, 'btn-secondary', EXTERNAL_ICON));
  }
  body.append(actions);

  swapContent(placeBody, body);
}

function addDetail(list, term, value) {
  var row = el('div');
  row.append(el('dt', null, term), el('dd', null, value));
  list.append(row);
}

// ---------- Shuffle, keep, share ----------

function shuffle() {
  var changed = [];
  if (!state.kept.movie && state.movie) {
    pickMovie();
    changed.push('Watch ' + state.movie.title + '.');
  }
  if (!state.kept.place && state.place) {
    pickPlace();
    changed.push('Eat at ' + state.place.name + '.');
  }
  if (changed.length) announce(changed.join(' '));
}

function toggleKeep(slot) {
  setKept(slot, !state.kept[slot]);
  var item = slot === 'movie' ? state.movie.title : state.place.name;
  announce((state.kept[slot] ? 'Keeping ' : 'No longer keeping ') + item + '.');
}

function setKept(slot, kept) {
  state.kept[slot] = kept;
  var button = keepButtons[slot];
  button.setAttribute('aria-pressed', String(kept));
  button.querySelector('.keep-text').textContent = kept ? 'Kept' : 'Keep';
  (slot === 'movie' ? movieSlot : placeSlot).classList.toggle('is-kept', kept);
  updateControls();
}

function updateControls() {
  var canShuffle = (!state.kept.movie && state.movie) || (!state.kept.place && state.place);
  btnShuffle.disabled = !canShuffle || state.loading.movie || state.loading.place;
  if (state.kept.movie && state.kept.place) {
    shuffleText.textContent = "You're all set";
  } else if (state.kept.movie || !state.movie) {
    shuffleText.textContent = 'Shuffle restaurant';
  } else if (state.kept.place || !state.place) {
    shuffleText.textContent = 'Shuffle movie';
  } else {
    shuffleText.textContent = 'Shuffle both';
  }
  keepButtons.movie.disabled = !state.movie || state.loading.movie;
  keepButtons.place.disabled = !state.place || state.loading.place;
  btnShare.disabled = !(state.movie || state.place);
}

function sharePlan() {
  var lines = ['Tonight:'];
  if (state.movie) lines.push('Watch ' + state.movie.title + (state.movie.year ? ' (' + state.movie.year + ')' : ''));
  if (state.place) lines.push('Eat at ' + state.place.name + (state.place.address ? ', ' + state.place.address : ''));
  var text = lines.join('\n');

  if (navigator.share) {
    navigator.share({ title: "Tonight's plan", text: text }).catch(function () { });
    return;
  }
  if (!navigator.clipboard) {
    toast("Your browser can't copy the plan here.");
    return;
  }
  navigator.clipboard.writeText(text).then(function () {
    toast('Plan copied. Paste it in a message.');
  }, function () {
    toast("Couldn't copy the plan. Your browser blocked it.");
  });
}

// ---------- Display helpers ----------

function setLoading(slot, isLoading) {
  state.loading[slot] = isLoading;
  var slotEl = slot === 'movie' ? movieSlot : placeSlot;
  slotEl.setAttribute('aria-busy', String(isLoading));
  if (isLoading) {
    var body = slot === 'movie' ? movieBody : placeBody;
    body.innerHTML = '';
    body.append(slot === 'movie' ? skeletonMovie() : skeletonPlace());
  }
  updateControls();
}

function skeletonMovie() {
  var wrap = el('div', 'movie');
  var info = el('div', 'info');
  info.append(skeleton('title'), skeleton('line', '35%'), skeleton('line'), skeleton('line'), skeleton('line', '70%'));
  wrap.append(skeleton('poster'), info);
  return wrap;
}

function skeletonPlace() {
  var wrap = el('div', 'place');
  var info = el('div', 'info');
  info.append(skeleton('title'), skeleton('line', '45%'), skeleton('line', '80%'));
  wrap.append(info, skeleton('map'));
  return wrap;
}

function skeleton(kind, width) {
  var node = el('div', 'skeleton skeleton-' + kind);
  node.setAttribute('aria-hidden', 'true');
  if (width) node.style.width = width;
  return node;
}

// Error or empty state inside a slot, with a recovery action
function showMessage(container, title, text, actionLabel, onAction) {
  var box = el('div', 'message');
  box.append(el('h3', 'pick-title', title), el('p', 'pick-text', text));
  var button = el('button', 'btn btn-secondary', actionLabel);
  button.type = 'button';
  button.addEventListener('click', onAction);
  box.append(button);
  container.innerHTML = '';
  container.append(box);
}

// replaces a slot's content with a short fade, so each shuffle reads as a change
function swapContent(container, content) {
  container.innerHTML = '';
  content.classList.add('enter');
  container.append(content);
}

function linkButton(label, href, style, icon, sameTab) {
  var link = el('a', 'btn ' + style);
  link.href = href;
  link.innerHTML = icon || '';
  link.append(el('span', null, label));
  if (!sameTab) {
    link.target = '_blank';
    link.rel = 'noopener';
    link.append(el('span', 'sr-only', ' (opens in a new tab)'));
  }
  return link;
}

function toast(text) {
  var node = document.getElementById('toast');
  if (!node) {
    node = el('div', 'toast');
    node.id = 'toast';
    node.setAttribute('aria-hidden', 'true'); // screen readers hear it through statusMessage
    document.body.append(node);
  }
  node.textContent = text;
  node.classList.add('show');
  announce(text);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { node.classList.remove('show'); }, 3000);
}

function announce(text) {
  statusMessage.textContent = text;
}

// Picks a random item, skipping ones shown recently when there's a choice
function pickFresh(list, slot, keyOf) {
  var recent = state.recent[slot];
  var fresh = list.filter(function (item) { return recent.indexOf(keyOf(item)) === -1; });
  if (!fresh.length) {
    // everything has been shown: start over, but still avoid the current pick
    var current = slot === 'movie' ? state.movie : state.place;
    fresh = list.length > 1 ? list.filter(function (item) { return item !== current; }) : list;
    recent.length = 0;
  }
  var choice = fresh[Math.floor(Math.random() * fresh.length)];
  recent.push(keyOf(choice));
  if (recent.length > RECENT_LIMIT) recent.shift();
  return choice;
}

// fetch() that parses JSON and gives up after `timeoutMs`
function getJson(url, options, timeoutMs) {
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, timeoutMs || REQUEST_TIMEOUT_MS);
  options = Object.assign({ signal: controller.signal }, options);
  return fetch(url, options).then(function (response) {
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }).finally(function () { clearTimeout(timer); });
}

// creates an element with an optional class and text
function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Straight-line distance between two points, in miles
function milesBetween(lat1, lon1, lat2, lon2) {
  var toRadians = Math.PI / 180;
  var dLat = (lat2 - lat1) * toRadians;
  var dLon = (lon2 - lon1) * toRadians;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRadians) * Math.cos(lat2 * toRadians) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Builds "123 Main St, Irvine, CA 92618" from OpenStreetMap address tags
function getAddress(tags) {
  var street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  var stateZip = [tags['addr:state'], tags['addr:postcode']].filter(Boolean).join(' ');
  return [street, tags['addr:city'], stateZip].filter(Boolean).join(', ');
}

// 'tex-mex' -> 'Tex-Mex', 'steak_house' -> 'Steak House'
function formatCuisine(cuisine) {
  return cuisine.replace(/_/g, ' ').replace(/(^|[\s-])\w/g, function (letter) {
    return letter.toUpperCase();
  });
}
