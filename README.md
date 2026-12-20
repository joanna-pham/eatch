# eatch
A front-end JavaScript application that utilizes The Movie Database API and the Geoapify Places API to generate random options for a movie and a nearby restaurant for indecisive users.

## Technologies Used
* Bootstrap 4
* CSS3
* HTML5
* JavaScript

## Live Demo
https://joanna-pham.github.io/eatch/

## Features
* Users can generate a random movie and restaurant
* Restaurants are picked from places within about 5 miles of the user's location (from the browser, or estimated from their IP address if they don't share it)

## Preview
![preview](images/preview.gif)

## Development

### Getting Started
1. Clone the repository.
    ```shell
    git clone https://github.com/joanna-pham/eatch
    cd eatch
    ```

2. Register for personal API keys at [Geoapify](https://myprojects.geoapify.com) (free plan: 3,000 requests/day, no credit card) and [The Movie Database API](https://developers.themoviedb.org/3/getting-started/introduction).

3. Paste your Geoapify key into `GEOAPIFY_API_KEY` at the top of `main.js`. In the Geoapify dashboard, restrict the key to your site's address (for example `https://joanna-pham.github.io`) so it can't be used elsewhere.

4. Serve the folder locally (for example with VS Code's Live Server, or `python -m http.server 8000`) and open it in your browser. Browsers only share the user's location with pages served over `https` or from `localhost`.
