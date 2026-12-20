# eatch
A front-end JavaScript application that utilizes Cinemeta, The Movie Database API and OpenStreetMap to generate random options for a movie and a nearby restaurant for indecisive users.

## Technologies Used
* CSS3
* HTML5
* JavaScript

## Live Demo
https://joanna-pham.github.io/eatch/

## Features
* Users can generate a random movie and restaurant
* Enter a city and how far you'll go (1 to 25 miles) to get a movie and a nearby restaurant
* Tap **Keep** on what you like, then **Shuffle** the rest (or press Space on a keyboard)
* Filter movies by genre and restaurants by the cuisines that are actually nearby
* See the restaurant on a map, get directions, call, or visit its website
* Share or copy the plan
* Returning visitors go straight to a new plan for their last city; change it from the location button at the top

## Preview
![preview](images/preview.gif)

## Development

### Getting Started
1. Clone the repository.
    ```shell
    git clone https://github.com/joanna-pham/eatch
    cd eatch
    ```

2. Restaurant data comes from OpenStreetMap ([Nominatim](https://nominatim.org/) for finding the city and the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) for restaurants), which needs no sign-up or API key. Movie data comes from Cinemeta (the free catalog behind Stremio, no key needed), with [The Movie Database API](https://developers.themoviedb.org/3/getting-started/introduction) as a backup if Cinemeta doesn't respond.

3. Open `index.html` in your browser, or serve the folder locally (for example with VS Code's Live Server).
