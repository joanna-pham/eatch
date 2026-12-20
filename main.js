// Restaurants come from OpenStreetMap, which is free and needs no sign-up or API key:
// Nominatim turns the city name into a map location, and the Overpass API
// finds restaurants within the chosen radius of it.
var GEOCODE_URL = 'https://nominatim.openstreetmap.org/search';
var OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
var MAX_RADIUS_MILES = 25;
var METERS_PER_MILE = 1609.34;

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

var movieArray = null;
var restaurantArray = null;
var rowMovie = document.getElementById('rowMovie');
var rowPlace = document.getElementById('rowPlace');
var movieText = document.getElementById('movieText');
var placeText = document.getElementById('placeText');
var container = document.querySelector('container');
var rowElt = document.querySelector('.row');
var loadingModal = document.getElementById('loadingModal');
var logo = document.getElementById('logo')

var header = document.getElementById('header')
header.addEventListener('click', handleHome)

var btnRegen = document.getElementById('btnRegenerate');
var searchForm = document.getElementById('searchForm');
var cityInput = document.getElementById('cityInput');
var radiusInput = document.getElementById('radiusInput');
var cityError = document.getElementById('cityError');
var radiusError = document.getElementById('radiusError');
var restaurantSearchKey = null; // which city + radius restaurantArray belongs to
var cityLocations = {}; // city name -> map location, so each city is only looked up once

searchForm.addEventListener('submit', handleClick);

// show a field's error when the visitor leaves it, and clear it as soon as it's fixed
cityInput.addEventListener('blur', function () { validateField(cityInput) });
radiusInput.addEventListener('blur', function () { validateField(radiusInput) });
cityInput.addEventListener('input', function () {
  if (cityInput.classList.contains('is-invalid')) validateField(cityInput)
});
radiusInput.addEventListener('input', function () {
  if (radiusInput.classList.contains('is-invalid')) validateField(radiusInput)
});

// fill in the last search so returning visitors can click straight away
try {
  cityInput.value = localStorage.getItem('eatchCity') || '';
  radiusInput.value = localStorage.getItem('eatchRadius') || radiusInput.value;
} catch (e) { }


// Returns an error message for the field, or '' when it's valid
function fieldError(input) {
  var value = input.value.trim();
  if (input === cityInput) {
    return value ? '' : 'Enter a city, like "Irvine, CA".';
  }
  var radius = Number(value);
  if (!value || isNaN(radius) || radius < 1 || radius > MAX_RADIUS_MILES) {
    return 'Enter a radius from 1 to ' + MAX_RADIUS_MILES + ' miles.';
  }
  return '';
}

function setFieldError(input, message) {
  var errorElt = input === cityInput ? cityError : radiusError;
  errorElt.textContent = message;
  input.classList.toggle('is-invalid', !!message);
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function validateField(input) {
  var message = fieldError(input);
  setFieldError(input, message);
  return !message;
}

function handleClick(event) { //when the form is sent, ajax requests are called
  event.preventDefault();

  var cityOk = validateField(cityInput);
  var radiusOk = validateField(radiusInput);
  if (!cityOk || !radiusOk) {
    (cityOk ? radiusInput : cityInput).focus();
    return;
  }
  var city = cityInput.value.trim();
  var radiusMiles = Number(radiusInput.value);

  reset();

  rowMovie.classList.add('row', 'border', 'border-white', 'rounded', 'bg-white', 'mx-1', 'my-3')
  rowMovie.classList.remove('d-none')
  rowPlace.classList.add('row', 'border', 'border-white', 'rounded', 'bg-white', 'mx-1', 'my-2')
  rowPlace.classList.remove('d-none')

  loadingModal.classList.remove('d-none');
  btnRegen.disabled = true;

  // the movie and the restaurant load side by side; hide the spinner when both are done
  var pending = 2;
  function done() {
    pending--;
    if (pending === 0) {
      loadingModal.classList.add('d-none');
      btnRegen.disabled = false;
    }
  }

  //The Movie Database API
  $.ajax({
    url: 'https://api.themoviedb.org/3/movie/top_rated?api_key=b67aeeb26d6866b85c4c2077bf8bbfc0&language=en-US&page=1',
    method: 'GET',
    success: function (data) {
      movieArray = data.results;
      renderMovie(data.results); //function with placeholder value (passing data as an argument to the function)
    },
    error: function (data) {
      console.log("TMDB Error:", data)
      showMessage(rowMovie, movieText, "Couldn't load a movie", "The movie service didn't respond. Check your connection, then click Regenerate.")
    },
    complete: done
  })

  //OpenStreetMap: restaurants near the chosen city
  loadRestaurants(city, radiusMiles, function (restaurants) {
    renderRestaurant(restaurants)
    try {
      localStorage.setItem('eatchCity', city);
      localStorage.setItem('eatchRadius', radiusMiles);
    } catch (e) { }
    done()
  }, function (title, text) {
    showMessage(rowPlace, placeText, title, text)
    done()
  })

  btnRegen.textContent = "Regenerate"
}

// Finds restaurants within radiusMiles of the city, then calls onSuccess(list)
// or onError(title, text). The list is kept, so Regenerate with the same city
// and radius picks a new restaurant without searching again.
function loadRestaurants(city, radiusMiles, onSuccess, onError) {
  var searchKey = city.toLowerCase() + '|' + radiusMiles;
  if (restaurantArray && restaurantArray.length && restaurantSearchKey === searchKey) {
    onSuccess(restaurantArray)
    return
  }

  findCity(city, function (location) {
    var query = '[out:json][timeout:25];' +
      'nwr["amenity"="restaurant"]["name"](around:' + Math.round(radiusMiles * METERS_PER_MILE) + ',' + location.lat + ',' + location.lon + ');' +
      'out center tags 300;';
    $.ajax({
      url: OVERPASS_URL,
      method: 'POST',
      data: { data: query },
      success: function (data) {
        var places = (data.elements || []).map(function (element) {
          var lat = element.lat !== undefined ? element.lat : element.center && element.center.lat;
          var lon = element.lon !== undefined ? element.lon : element.center && element.center.lon;
          return {
            tags: element.tags || {},
            lat: lat,
            lon: lon,
            distanceMiles: lat !== undefined ? milesBetween(location.lat, location.lon, lat, lon) : null,
            cityLabel: location.label
          }
        })
        if (!places.length) {
          onError("No restaurants found", "We couldn't find any restaurants within " + radiusMiles + " miles of " + location.label + ". Try a bigger radius.")
          return
        }
        restaurantArray = places
        restaurantSearchKey = searchKey
        onSuccess(restaurantArray)
      },
      error: function (data) {
        console.log("Overpass Error:", data)
        onError("Couldn't load a restaurant", "The restaurant service is busy or didn't respond. Wait a moment, then click Regenerate.")
      }
    })
  }, function () {
    setFieldError(cityInput, 'We couldn\'t find "' + city + '". Check the spelling, or add the state, like "Irvine, CA".')
    onError("We couldn't find that city", 'Check the spelling of "' + city + '", or add the state or country, like "Irvine, CA".')
  }, function () {
    onError("Couldn't look up that city", "The map service didn't respond. Check your connection, then click Regenerate.")
  })
}

// Looks up a city name on OpenStreetMap. Calls onFound({ lat, lon, label }),
// onNotFound() when there's no match, or onError() when the lookup fails.
function findCity(city, onFound, onNotFound, onError) {
  var cacheKey = city.toLowerCase();
  if (cityLocations[cacheKey]) {
    onFound(cityLocations[cacheKey])
    return
  }
  $.ajax({
    url: GEOCODE_URL,
    method: 'GET',
    data: { q: city, format: 'jsonv2', limit: 1, addressdetails: 0 },
    success: function (results) {
      if (!results || !results.length) {
        onNotFound()
        return
      }
      var match = results[0];
      cityLocations[cacheKey] = {
        lat: Number(match.lat),
        lon: Number(match.lon),
        label: match.name || city
      };
      onFound(cityLocations[cacheKey])
    },
    error: function (data) {
      console.log("Nominatim Error:", data)
      onError()
    }
  })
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

// Shows a short message inside a card in place of its usual content
function showMessage(row, textDiv, title, text) {
  var heading = document.createElement('h2');
  heading.textContent = title;
  var body = document.createElement('p');
  body.textContent = text;
  textDiv.classList.remove('col-sm-7');
  textDiv.classList.add('col-11', 'py-3', 'text-center');
  textDiv.append(heading, body);
  row.append(textDiv);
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

function renderMovie() { //define function has a function keyword -- i.e. renderData
  var randomNumber = Math.floor(Math.random() * movieArray.length) //pick random number from length of array
  var randomMovie = movieArray[randomNumber]

  var randomPosterPath = randomMovie['poster_path']; //image path data

  var movieHeaderDiv = document.createElement('div');
  movieHeaderDiv.classList.add('col-11', 'm-2', 'd-flex', 'justify-content-center', 'align-items-center')

  var movieHeader = document.createElement('img');
  movieHeader.src = './images/watch-this.png'
  movieHeader.classList.add('movie-header-img', 'mb-2')

  var createImg = document.createElement('img');
  var movieImageDiv = document.createElement('div');
  movieImageDiv.classList.add('col-sm-3', 'd-flex', 'justify-content-center', 'align-items-center');
  createImg.src = 'https://image.tmdb.org/t/p/' + 'w200' + randomPosterPath;
  createImg.classList.add('movie-image', 'mb-3');

  var pEltTitle = document.createElement('h2');
  pEltTitle.textContent = randomMovie.original_title;

  var pSummary = document.createElement('p');
  pSummary.textContent = 'Summary: ' + randomMovie.overview;

  movieText.append(pEltTitle, pSummary);
  movieHeaderDiv.appendChild(movieHeader);
  movieImageDiv.appendChild(createImg);
  rowMovie.append(movieHeaderDiv, movieImageDiv, movieText);
}

function renderRestaurant() {
  var randomNumber = Math.floor(Math.random() * restaurantArray.length)
  var randomPlace = restaurantArray[randomNumber]
  var tags = randomPlace.tags

  var placeHeaderDiv = document.createElement('div');
  placeHeaderDiv.classList.add('col-11', 'm-2', 'd-flex', 'justify-content-center', 'align-items-center')

  var placeHeader = document.createElement('img');
  placeHeader.src = './images/eat-this.png';
  placeHeader.classList.add('place-header-img', 'mb-2')

  var placeImg = document.createElement('img');
  placeImg.classList.add('restaurant-image', 'm-2');
  var placeImageDiv = document.createElement('div');
  placeImageDiv.classList.add('col-sm-3', 'd-flex', 'justify-content-center', 'align-items-center')

  var cuisines = getCuisines(tags);
  var cuisineImgUrl = null;
  for (var i = 0; i < cuisines.length; i++) {
    if (cuisineImage.hasOwnProperty(cuisines[i])) {
      cuisineImgUrl = cuisineImage[cuisines[i]]
      break
    }
  }
  placeImg.src = cuisineImgUrl || './images/food-image.png';

  var pEltPlace = document.createElement('h2');
  pEltPlace.textContent = tags.name;

  var details = [pEltPlace];

  var address = getAddress(tags);
  if (address) {
    var pPlaceAddress = document.createElement('p');
    pPlaceAddress.textContent = address;
    details.push(pPlaceAddress);
  }

  if (typeof randomPlace.distanceMiles === 'number') {
    var pDistance = document.createElement('p');
    var miles = randomPlace.distanceMiles;
    pDistance.textContent = (miles < 0.1 ? 'Less than 0.1' : miles.toFixed(1)) + ' miles from ' + randomPlace.cityLabel;
    details.push(pDistance);
  }

  if (cuisines.length) {
    var pCuisine = document.createElement('p');
    pCuisine.textContent = "Cuisine: " + cuisines.map(formatCuisine).join(', ');
    details.push(pCuisine);
  }

  var phone = tags.phone || tags['contact:phone'];
  if (phone) {
    var pNumber = document.createElement('p');
    pNumber.textContent = phone;
    details.push(pNumber);
  }

  var hours = tags.opening_hours;
  if (hours) {
    var pTime = document.createElement('p');
    pTime.textContent = "Hours: " + hours;
    details.push(pTime);
  }

  var pMap = document.createElement('p');
  var mapLink = document.createElement('a');
  mapLink.href = 'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(tags.name + ', ' + (address || randomPlace.cityLabel));
  mapLink.target = '_blank';
  mapLink.rel = 'noopener';
  mapLink.textContent = 'Open in Google Maps';
  pMap.appendChild(mapLink);
  details.push(pMap);

  var disclaimer = document.createElement('p');
  disclaimer.setAttribute('class', 'disclaimer-text')
  disclaimer.textContent = "*Some featured images are used for illustration purposes only. Actual meal appearances will vary."
  details.push(disclaimer);

  var attribution = document.createElement('p');
  attribution.setAttribute('class', 'disclaimer-text')
  attribution.innerHTML = 'Restaurant data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  details.push(attribution);

  placeText.append.apply(placeText, details);
  placeHeaderDiv.appendChild(placeHeader);
  placeImageDiv.appendChild(placeImg);
  rowPlace.append(placeHeaderDiv, placeImageDiv, placeText)
}

function reset() {
  rowPlace.innerHTML = "";
  placeText.innerHTML = "";
  rowMovie.innerHTML = "";
  movieText.innerHTML = "";
  movieText.className = 'col-sm-7 movie-text';
  placeText.className = 'col-sm-7 place-text';
  logo.setAttribute('class', 'd-none')
}

function handleHome(){
  rowMovie.setAttribute('class', 'd-none')
  rowPlace.setAttribute('class', 'd-none')
  logo.classList.remove('d-none')
  logo.classList.add('logo-img')
  btnRegen.textContent = 'What to eatch?'
}
