# A server that follows main

What gets to `main`, by a commit or by a pull request that is merged, reaches the server by itself if it passes the tests.

1. **GitHub tries it** ([main.yml](../.github/workflows/main.yml)): format, types, lint, the server tests, and every browser test against
   the images just built. A pull request is tried in the same way and publishes nothing.
2. **It publishes those same images** in `ghcr.io/seerendo`, named after the commit. Changes only in `docs/` or in a `.md` publish
   none: there is nothing to start again.
3. **The server looks every two minutes** ([grafiatris-update](../docker/deploy/grafiatris-update)) for the newest commit of `main` that
   has images, and moves to it. It builds nothing, GitHub has no key of the server, and no port is opened for it.

## What it does on the server

- **A copy of the database first.** Without one nothing is changed.
- **If the migrations change**, the application is stopped before the copy, so that nothing written is left out of it.
- **If the new version does not start**, the images and the files of before come back, and the copy too when the migrations changed: an
  old version does not open a newer database. Nothing is lost: what there was is copied again before it is restored. That commit is not
  tried again; the next one is.
- **It stops and says so** if somebody changed files there by hand, and it never follows a `main` that was rewritten.
- The application is away for some seconds while it changes, at whatever hour that is. `pause` leaves it for later.

`.env`, the keys and the data are never touched.

## To install it

On a server that already runs from a clone of the repository, with Docker, `flock` and cron, as somebody who may use Docker:

```sh
docker/deploy/grafiatris-update install
docker/deploy/grafiatris-update status   # what runs, what waits and what went wrong
docker/deploy/grafiatris-update pause    # stays as it is, until resume
```

The two packages have to be public in GitHub, or the server has to sign in with `docker login ghcr.io`. What it did is in
`~/.local/state/grafiatris-update/log`. To take it away, delete its line with `crontab -e`.

## What to know

- **Whoever can write in `main` can change what runs on the server**, with the data that it has. Two-step verification in GitHub, and
  few people with leave to write.
- **Tests that fail** are told by GitHub in a mail. **A version that does not start on the server** is only told by `status` and the log.
- To go back to an older version on purpose, revert the commit in `main`: the history only goes forward.
