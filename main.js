// Restaurants come from OpenStreetMap, which is free and needs no sign-up or API key:
// Nominatim turns the city name into a map location, and the Overpass API
// finds restaurants within the chosen radius of it.
var GEOCODE_URL = 'https://nominatim.openstreetmap.org/search';
var OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
// Movies come from Cinemeta (the free catalog behind the Stremio app; no sign-up or key),
// with The Movie Database as a backup in case Cinemeta is down.
var CINEMETA_URL = 'https://v3-cinemeta.strem.io/catalog/movie/top';
var TMDB_URL = 'https://api.themoviedb.org/3/movie/popular?api_key=b67aeeb26d6866b85c4c2077bf8bbfc0&language=en-US&page=';
var REQUEST_TIMEOUT_MS = 12000; // give up on a slow service instead of loading forever
var METERS_PER_MILE = 1609.34;
var RADIUS_OPTIONS = [1, 3, 5, 10, 25];

var cuisineImage = {
  american: './images/food-american.jpg',
  california: './images/food-american.jpg',
  burger: './images/food-american.jpg',
  barbecue: './images/food-american.jpg',
  steak_house: './images/food-american.jpg',
  diner: './images/food-american.jpg',
  sandwich: './images/food-american.jpg',
  cuban: './images/food-cuban.jpg',
  dessert: './images/food-dessert.jpg',
  ice_cream: './images/food-dessert.jpg',
  cake: './images/food-dessert.jpg',
  donut: './images/food-dessert.jpg',
  mexican: './images/food-mexican.jpg',
  'tex-mex': './images/food-mexican.jpg',
  seafood: './images/food-seafood.jpg',
  fish: './images/food-seafood.jpg',
  vegetarian: './images/food-vegetarian.jpg',
  vegan: './images/food-vegetarian.jpg'
}

var SHUFFLE_ICON = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22M18 2l4 4-4 4M2 6h1.9c1.5 0 2.9.9 3.6 2.2M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8M18 14l4 4-4 4"/></svg>';
var MAP_ICON = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
var INFO_ICON = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';

var movieArray = null;
var restaurantArray = null;
var currentMovie = null;
var currentPlace = null;
var restaurantSearchKey = null; // which city + radius restaurantArray belongs to
var cityLocations = {}; // city name -> map location, so each city is only looked up once
var lastSearch = null; // { city, radiusMiles } of the last search, for "Try again"

var searchForm = document.getElementById('searchForm');
var cityInput = document.getElementById('cityInput');
var cityError = document.getElementById('cityError');
var btnSearch = document.getElementById('btnRegenerate');
var btnShuffleBoth = document.getElementById('btnShuffleBoth');
var results = document.getElementById('results');
var resultsSubtitle = document.getElementById('resultsSubtitle');
var movieCard = document.getElementById('movieCard');
var placeCard = document.getElementById('placeCard');
var statusMessage = document.getElementById('statusMessage');

$.ajaxSetup({ timeout: REQUEST_TIMEOUT_MS });

searchForm.addEventListener('submit', handleSearch);
btnShuffleBoth.addEventListener('click', function () {
  shuffleMovie();
  shufflePlace();
  announce('Shuffled. ' + describePicks());
});

// clear the city error as soon as the visitor fixes it
cityInput.addEventListener('input', function () {
  if (cityInput.getAttribute('aria-invalid') === 'true' && cityInput.value.trim()) setCityError('');
});

// fill in the last search so returning visitors can start straight away
try {
  cityInput.value = localStorage.getItem('eatchCity') || '';
  setRadius(Number(localStorage.getItem('eatchRadius')) || 5);
} catch (e) { }

// ---------- Search ----------

function handleSearch(event) {
  event.preventDefault();

  var city = cityInput.value.trim();
  if (!city) {
    setCityError('Enter a city, like "Irvine, CA".');
    cityInput.focus();
    return;
  }
  setCityError('');
  runSearch(city, getRadius());
}

function runSearch(city, radiusMiles) {
  lastSearch = { city: city, radiusMiles: radiusMiles };
  document.body.classList.add('has-results');
  results.hidden = false;
  resultsSubtitle.textContent = 'Within ' + radiusMiles + ' mi of ' + city;
  btnShuffleBoth.disabled = true;
  setSearching(true);
  announce('Finding a movie and a restaurant near ' + city + '.');

  showSkeleton(movieCard);
  showSkeleton(placeCard);
  scrollToResults();

  var pending = 2;
  function done() {
    pending--;
    if (pending === 0) {
      setSearching(false);
      btnShuffleBoth.disabled = !(currentMovie && currentPlace);
      announce(describePicks());
    }
  }

  loadMovies(function () {
    shuffleMovie();
    done();
  }, function () {
    showCardMessage(movieCard, 'Watch this', "Couldn't load a movie",
      "The movie services didn't respond in time. Check your connection and try again.", retryLastSearch);
    done();
  });

  loadRestaurants(city, radiusMiles, function () {
    try {
      localStorage.setItem('eatchCity', city);
      localStorage.setItem('eatchRadius', radiusMiles);
    } catch (e) { }
    shufflePlace();
    done();
  }, function (title, text, canRetry) {
    showCardMessage(placeCard, 'Eat this', title, text, canRetry ? retryLastSearch : null);
    done();
  });
}

function retryLastSearch() {
  if (lastSearch) runSearch(lastSearch.city, lastSearch.radiusMiles);
}

function setSearching(isSearching) {
  btnSearch.disabled = isSearching;
  btnSearch.textContent = isSearching ? 'Picking…' : 'Pick my movie & meal';
}

function setCityError(message) {
  cityError.textContent = message;
  cityInput.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function getRadius() {
  var checked = searchForm.querySelector('input[name="radius"]:checked');
  return checked ? Number(checked.value) : 5;
}

// selects the radius chip closest to the saved value
function setRadius(miles) {
  var closest = RADIUS_OPTIONS.reduce(function (best, option) {
    return Math.abs(option - miles) < Math.abs(best - miles) ? option : best;
  });
  var input = searchForm.querySelector('input[name="radius"][value="' + closest + '"]');
  if (input) input.checked = true;
}

function scrollToResults() {
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  results.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

function announce(text) {
  statusMessage.textContent = text;
}

function describePicks() {
  var parts = [];
  if (currentMovie) parts.push('Watch ' + currentMovie.title + '.');
  if (currentPlace) parts.push('Eat at ' + currentPlace.tags.name + '.');
  return parts.join(' ');
}

// ---------- Data ----------

// Loads a list of popular movies once per visit: Cinemeta first, then TMDB as a backup.
// Each movie is { title, year, rating, overview, poster, link }.
function loadMovies(onSuccess, onError) {
  if (movieArray && movieArray.length) {
    onSuccess();
    return;
  }
  function useMovies(list) {
    movieArray = list.filter(function (movie) { return movie.title && movie.poster });
    return movieArray.length > 0;
  }

  // Cinemeta returns 50 or so movies per page; start at a random page for variety
  var skip = 50 * Math.floor(Math.random() * 4);
  $.ajax({
    url: CINEMETA_URL + (skip ? '/skip=' + skip : '') + '.json',
    method: 'GET',
    dataType: 'json',
    success: function (data) {
      if (useMovies((data.metas || []).map(fromCinemeta))) {
        onSuccess();
      } else {
        loadMoviesFromTmdb(useMovies, onSuccess, onError);
      }
    },
    error: function (data) {
      console.log('Cinemeta Error:', data);
      loadMoviesFromTmdb(useMovies, onSuccess, onError);
    }
  });
}

function loadMoviesFromTmdb(useMovies, onSuccess, onError) {
  $.ajax({
    url: TMDB_URL + (1 + Math.floor(Math.random() * 5)),
    method: 'GET',
    success: function (data) {
      if (useMovies((data.results || []).map(fromTmdb))) {
        onSuccess();
      } else {
        onError();
      }
    },
    error: function (data) {
      console.log('TMDB Error:', data);
      onError();
    }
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
    link: imdbId ? 'https://www.imdb.com/title/' + imdbId + '/' : null
  };
}

function fromTmdb(movie) {
  return {
    title: movie.title,
    year: (movie.release_date || '').slice(0, 4),
    rating: movie.vote_average || null,
    overview: movie.overview || '',
    poster: movie.poster_path ? 'https://image.tmdb.org/t/p/w342' + movie.poster_path : '',
    link: 'https://www.themoviedb.org/movie/' + movie.id
  };
}

// Finds restaurants within radiusMiles of the city, then calls onSuccess()
// or onError(title, text, canRetry). The list is kept, so the same city and
// radius are only searched once.
function loadRestaurants(city, radiusMiles, onSuccess, onError) {
  var searchKey = city.toLowerCase() + '|' + radiusMiles;
  if (restaurantArray && restaurantArray.length && restaurantSearchKey === searchKey) {
    onSuccess();
    return;
  }
  restaurantArray = null;
  currentPlace = null;

  findCity(city, function (location) {
    var query = '[out:json][timeout:25];' +
      'nwr["amenity"="restaurant"]["name"](around:' + Math.round(radiusMiles * METERS_PER_MILE) + ',' + location.lat + ',' + location.lon + ');' +
      'out center tags 300;';
    $.ajax({
      url: OVERPASS_URL,
      method: 'POST',
      timeout: 30000,
      data: { data: query },
      success: function (data) {
        var places = (data.elements || []).map(function (element) {
          var lat = element.lat !== undefined ? element.lat : element.center && element.center.lat;
          var lon = element.lon !== undefined ? element.lon : element.center && element.center.lon;
          return {
            tags: element.tags || {},
            distanceMiles: lat !== undefined ? milesBetween(location.lat, location.lon, lat, lon) : null,
            cityLabel: location.label
          };
        });
        if (!places.length) {
          onError('No restaurants found',
            "We couldn't find any restaurants within " + radiusMiles + ' mi of ' + location.label + '. Pick a bigger distance and search again.', false);
          return;
        }
        restaurantArray = places;
        restaurantSearchKey = searchKey;
        onSuccess();
      },
      error: function (data) {
        console.log('Overpass Error:', data);
        onError("Couldn't load a restaurant", 'The restaurant service is busy right now. Wait a moment, then try again.', true);
      }
    });
  }, function () {
    setCityError('We couldn\'t find "' + city + '". Check the spelling, or add the state, like "Irvine, CA".');
    onError("We couldn't find that city",
      'Check the spelling of "' + city + '", or add the state or country, like "Irvine, CA".', false);
  }, function () {
    onError("Couldn't look up that city", "The map service didn't respond. Check your connection and try again.", true);
  });
}

// Looks up a city name on OpenStreetMap. Calls onFound({ lat, lon, label }),
// onNotFound() when there's no match, or onError() when the lookup fails.
function findCity(city, onFound, onNotFound, onError) {
  var cacheKey = city.toLowerCase();
  if (cityLocations[cacheKey]) {
    onFound(cityLocations[cacheKey]);
    return;
  }
  $.ajax({
    url: GEOCODE_URL,
    method: 'GET',
    data: { q: city, format: 'jsonv2', limit: 1, addressdetails: 0 },
    success: function (found) {
      if (!found || !found.length) {
        onNotFound();
        return;
      }
      cityLocations[cacheKey] = {
        lat: Number(found[0].lat),
        lon: Number(found[0].lon),
        label: found[0].name || city
      };
      onFound(cityLocations[cacheKey]);
    },
    error: function (data) {
      console.log('Nominatim Error:', data);
      onError();
    }
  });
}

// Picks a random item, avoiding the current one when there's a choice
function pickRandom(list, current) {
  if (list.length === 1) return list[0];
  var choice;
  do {
    choice = list[Math.floor(Math.random() * list.length)];
  } while (choice === current);
  return choice;
}

// ---------- Rendering ----------

function shuffleMovie() {
  if (!movieArray || !movieArray.length) return;
  currentMovie = pickRandom(movieArray, currentMovie);
  renderMovie(currentMovie);
}

function shufflePlace() {
  if (!restaurantArray || !restaurantArray.length) return;
  currentPlace = pickRandom(restaurantArray, currentPlace);
  renderRestaurant(currentPlace);
}

function renderMovie(movie) {
  var posterUrl = movie.poster;
  var meta = [movie.year, movie.rating ? '★ ' + movie.rating.toFixed(1) : ''].filter(Boolean).join(' · ');

  movieCard.innerHTML = '';
  movieCard.setAttribute('aria-busy', 'false');

  var media = el('div', 'card-media poster');
  var backdrop = el('img', 'backdrop');
  backdrop.src = posterUrl;
  backdrop.alt = '';
  var poster = el('img', 'poster-img');
  poster.src = posterUrl;
  poster.alt = 'Poster for ' + movie.title;
  // if the poster can't load, show a plain placeholder instead of a broken image
  poster.onerror = function () {
    var fallback = el('div', 'poster-fallback', movie.title);
    fallback.setAttribute('aria-hidden', 'true');
    backdrop.remove();
    poster.replaceWith(fallback);
  };
  media.append(backdrop, poster, el('span', 'card-label', 'Watch this'));

  var body = el('div', 'card-body');
  body.append(el('h3', 'card-title', movie.title));
  if (meta) body.append(el('p', 'card-meta', meta));
  if (movie.overview) body.append(el('p', 'card-text', movie.overview));

  var actions = el('div', 'card-actions');
  actions.append(actionButton('Shuffle movie', SHUFFLE_ICON, function () {
    shuffleMovie();
    announce('New movie: ' + currentMovie.title + '.');
  }));
  if (movie.link) actions.append(actionLink('Movie details', INFO_ICON, movie.link));

  movieCard.append(media, body, actions);
}

function renderRestaurant(place) {
  var tags = place.tags;
  var cuisines = getCuisines(tags);
  var address = getAddress(tags);

  var imageUrl = null;
  for (var i = 0; i < cuisines.length; i++) {
    if (cuisineImage.hasOwnProperty(cuisines[i])) {
      imageUrl = cuisineImage[cuisines[i]];
      break;
    }
  }

  placeCard.innerHTML = '';
  placeCard.setAttribute('aria-busy', 'false');

  var media = el('div', 'card-media');
  var photo = el('img');
  photo.src = imageUrl || './images/food-image.png';
  photo.alt = '';
  media.append(photo, el('span', 'card-label', 'Eat this'), el('span', 'photo-note', 'Example photo'));

  var meta = [];
  if (typeof place.distanceMiles === 'number') {
    meta.push(place.distanceMiles < 0.1 ? '< 0.1 mi' : place.distanceMiles.toFixed(1) + ' mi');
  }
  if (cuisines.length) meta.push(cuisines.slice(0, 2).map(formatCuisine).join(', '));

  var body = el('div', 'card-body');
  body.append(el('h3', 'card-title', tags.name));
  if (meta.length) body.append(el('p', 'card-meta', meta.join(' · ')));

  var details = el('ul', 'card-details');
  if (address) details.append(el('li', null, address));
  if (tags.opening_hours) details.append(el('li', null, 'Hours: ' + tags.opening_hours));
  var phone = tags.phone || tags['contact:phone'];
  if (phone) {
    var phoneItem = el('li');
    var phoneLink = el('a', null, phone);
    phoneLink.href = 'tel:' + phone.replace(/[^\d+]/g, '');
    phoneItem.append(phoneLink);
    details.append(phoneItem);
  }
  if (details.childNodes.length) body.append(details);

  var actions = el('div', 'card-actions');
  actions.append(
    actionButton('Shuffle restaurant', SHUFFLE_ICON, function () {
      shufflePlace();
      announce('New restaurant: ' + currentPlace.tags.name + '.');
    }),
    actionLink('Get directions', MAP_ICON,
      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(tags.name + ', ' + (address || place.cityLabel)), true)
  );

  placeCard.append(media, body, actions);
}

// Placeholder shaped like a result card, shown while loading
function showSkeleton(card) {
  card.innerHTML = '';
  card.setAttribute('aria-busy', 'true');
  var body = el('div', 'card-body');
  body.append(
    el('div', 'skeleton skeleton-title'),
    lineSkeleton('40%'),
    lineSkeleton('100%'),
    lineSkeleton('85%')
  );
  card.append(el('div', 'skeleton skeleton-media'), body);
}

function lineSkeleton(width) {
  var line = el('div', 'skeleton skeleton-line');
  line.style.width = width;
  return line;
}

// Error or empty state inside a card, with an optional "Try again" button
function showCardMessage(card, label, title, text, onRetry) {
  card.innerHTML = '';
  card.setAttribute('aria-busy', 'false');
  var box = el('div', 'card-message');
  box.append(el('span', 'card-label', label), el('h3', 'card-title', title), el('p', 'card-text', text));
  if (onRetry) {
    box.append(actionButton('Try again', null, onRetry));
  }
  card.append(box);
}

function actionButton(label, icon, onClick) {
  var button = el('button', 'btn btn-secondary btn-small');
  button.type = 'button';
  button.innerHTML = (icon || '') + '<span></span>';
  button.lastChild.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function actionLink(label, icon, href, primary) {
  var link = el('a', 'btn btn-small ' + (primary ? 'btn-primary' : 'btn-secondary'));
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.innerHTML = icon + '<span></span>';
  link.lastChild.textContent = label;
  return link;
}

// creates an element with an optional class and text
function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- Helpers ----------

// Straight-line distance between two points, in miles
function milesBetween(lat1, lon1, lat2, lon2) {
  var toRadians = Math.PI / 180;
  var dLat = (lat2 - lat1) * toRadians;
  var dLon = (lon2 - lon1) * toRadians;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRadians) * Math.cos(lat2 * toRadians) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// OpenStreetMap cuisine tag "mexican;tex-mex" -> ['mexican', 'tex-mex']
function getCuisines(tags) {
  return (tags.cuisine || '').toLowerCase().split(/[;,]\s*/).filter(Boolean);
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
