# Run PokeGuess

PokeGuess is a Pokémon quiz. Four accepted answers defeat a wild Pokémon. Rarer answers earn more points for your partner.

## Local play

Extract the archive and install the Python dependencies with `python -m pip install -r requirements.txt`. Run `python run.py` and open [the local game](http://127.0.0.1:8765). Python creates the SQLite database at `var/game.sqlite3`. Set `POKEGUESS_DB` to use a different file. The release includes the sprites, fonts and questions needed for play.

## Production

Configure `POKEGUESS_ENV=production`, a PostgreSQL `DATABASE_URL` and `POKEGUESS_ORIGIN` with the public HTTPS origin. Keep these values in the hosting platform’s environment or secret store. Start the ASGI application with `python -m uvicorn server:app` behind HTTPS. The application applies the bundled database migrations at startup.

## Credits

PokéAPI supplies the species relationships, move data and battle sprite records. Bulbapedia supplies credited references for editorial prompts. The game links its sources after each round. [PokéAPI](https://pokeapi.co/) · [Bulbapedia](https://bulbapedia.bulbagarden.net/)

PokeGuess is an unofficial fan project. It is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company.
