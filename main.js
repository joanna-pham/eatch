// Geoapify Places API (free plan: 3,000 requests/day, no credit card).
// Get a key at https://myprojects.geoapify.com and paste it below.
// In the Geoapify dashboard, restrict the key to your site's address
// (e.g. https://joanna-pham.github.io) so nobody else can use it.
var GEOAPIFY_API_KEY = 'YOUR_GEOAPIFY_API_KEY';
var SEARCH_RADIUS_METERS = 8000; // about 5 miles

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
btnRegen.addEventListener('click', handleClick);


function handleClick() { //when button is clicked, ajax requests are called
  reset();

  rowMovie.classList.add('row', 'border', 'border-white', 'rounded', 'bg-white', 'mx-1', 'my-3')
  rowMovie.classList.remove('d-none')
  rowPlace.classList.add('row', 'border', 'border-white', 'rounded', 'bg-white', 'mx-1', 'my-2')
  rowPlace.classList.remove('d-none')

  loadingModal.classList.remove('d-none');

  // the movie and the restaurant load side by side; hide the spinner when both are done
  var pending = 2;
  function done() {
    pending--;
    if (pending === 0) {
      loadingModal.classList.add('d-none');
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

  //Geoapify: restaurants near the visitor
  loadRestaurants(function (restaurants) {
    renderRestaurant(restaurants)
    done()
  }, function (title, text) {
    showMessage(rowPlace, placeText, title, text)
    done()
  })

  btnRegen.textContent = "Regenerate"
}

// Finds restaurants near the visitor, then calls onSuccess(list) or onError(title, text).
// The list is kept, so Regenerate picks a new restaurant without searching again.
function loadRestaurants(onSuccess, onError) {
  if (!GEOAPIFY_API_KEY || GEOAPIFY_API_KEY === 'YOUR_GEOAPIFY_API_KEY') {
    onError("Restaurant search isn't set up yet", "Add a Geoapify API key at the top of main.js to find restaurants near you.")
    return
  }
  if (restaurantArray && restaurantArray.length) {
    onSuccess(restaurantArray)
    return
  }

  getVisitorLocation(function (location) {
    $.ajax({
      url: 'https://api.geoapify.com/v2/places',
      method: 'GET',
      data: {
        categories: 'catering.restaurant',
        filter: 'circle:' + location.lon + ',' + location.lat + ',' + SEARCH_RADIUS_METERS,
        bias: 'proximity:' + location.lon + ',' + location.lat,
        limit: 100,
        apiKey: GEOAPIFY_API_KEY
      },
      success: function (data) {
        var places = (data.features || []).filter(function (feature) {
          return feature.properties && feature.properties.name
        })
        if (!places.length) {
          onError("No restaurants found nearby", "We couldn't find any restaurants within 5 miles of you. Click Regenerate to try again.")
          return
        }
        restaurantArray = places
        onSuccess(restaurantArray)
      },
      error: function (data) {
        console.log("Geoapify Error:", data)
        onError("Couldn't load a restaurant", "The restaurant service didn't respond. Check your connection, then click Regenerate.")
      }
    })
  }, function () {
    onError("We couldn't tell where you are", "Allow location access for this site in your browser, then click Regenerate.")
  })
}

// Asks the browser for the visitor's location. If they say no (or it isn't
// available), falls back to an approximate location from their IP address.
function getVisitorLocation(onLocation, onFail) {
  function fromIpAddress() {
    $.ajax({
      url: 'https://api.geoapify.com/v1/ipinfo',
      method: 'GET',
      data: { apiKey: GEOAPIFY_API_KEY },
      success: function (data) {
        if (data && data.location) {
          onLocation({ lat: data.location.latitude, lon: data.location.longitude })
        } else {
          onFail()
        }
      },
      error: onFail
    })
  }

  if (!navigator.geolocation) {
    fromIpAddress()
    return
  }
  navigator.geolocation.getCurrentPosition(function (position) {
    onLocation({ lat: position.coords.latitude, lon: position.coords.longitude })
  }, fromIpAddress, { timeout: 10000, maximumAge: 600000 })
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

// "mexican;tex-mex" or "catering.restaurant.pizza" -> ['mexican', 'tex-mex']
function getCuisines(place) {
  var raw = (place.catering && place.catering.cuisine) ||
    (place.datasource && place.datasource.raw && place.datasource.raw.cuisine) || '';
  var cuisines = raw ? raw.toLowerCase().split(/[;,]\s*/) : [];
  if (!cuisines.length && place.categories) {
    place.categories.forEach(function (category) {
      var match = category.match(/^catering\.restaurant\.(.+)$/);
      if (match) {
        cuisines.push(match[1]);
      }
    })
  }
  return cuisines.filter(Boolean);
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
  var randomPlace = restaurantArray[randomNumber].properties
  var raw = (randomPlace.datasource && randomPlace.datasource.raw) || {}

  var placeHeaderDiv = document.createElement('div');
  placeHeaderDiv.classList.add('col-11', 'm-2', 'd-flex', 'justify-content-center', 'align-items-center')

  var placeHeader = document.createElement('img');
  placeHeader.src = './images/eat-this.png';
  placeHeader.classList.add('place-header-img', 'mb-2')

  var placeImg = document.createElement('img');
  placeImg.classList.add('restaurant-image', 'm-2');
  var placeImageDiv = document.createElement('div');
  placeImageDiv.classList.add('col-sm-3', 'd-flex', 'justify-content-center', 'align-items-center')

  var cuisines = getCuisines(randomPlace);
  var cuisineImgUrl = null;
  for (var i = 0; i < cuisines.length; i++) {
    if (cuisineImage.hasOwnProperty(cuisines[i])) {
      cuisineImgUrl = cuisineImage[cuisines[i]]
      break
    }
  }
  placeImg.src = cuisineImgUrl || './images/food-image.png';

  var pEltPlace = document.createElement('h2');
  pEltPlace.textContent = randomPlace.name;

  var pPlaceAddress = document.createElement('p');
  pPlaceAddress.textContent = randomPlace.address_line2 || randomPlace.formatted || '';

  var details = [pEltPlace, pPlaceAddress];

  if (typeof randomPlace.distance === 'number') {
    var pDistance = document.createElement('p');
    var miles = randomPlace.distance / 1609.34;
    pDistance.textContent = (miles < 0.1 ? 'Less than 0.1' : miles.toFixed(1)) + ' miles away';
    details.push(pDistance);
  }

  if (cuisines.length) {
    var pCuisine = document.createElement('p');
    pCuisine.textContent = "Cuisine: " + cuisines.map(formatCuisine).join(', ');
    details.push(pCuisine);
  }

  var phone = (randomPlace.contact && randomPlace.contact.phone) || raw.phone;
  if (phone) {
    var pNumber = document.createElement('p');
    pNumber.textContent = phone;
    details.push(pNumber);
  }

  var hours = randomPlace.opening_hours || raw.opening_hours;
  if (hours) {
    var pTime = document.createElement('p');
    pTime.textContent = "Hours: " + hours;
    details.push(pTime);
  }

  var pMap = document.createElement('p');
  var mapLink = document.createElement('a');
  mapLink.href = 'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(randomPlace.name + ', ' + (randomPlace.formatted || ''));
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
  attribution.innerHTML = 'Restaurant data: <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Powered by Geoapify</a> | ' +
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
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
