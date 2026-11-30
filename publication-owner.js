'use strict';

const publicationSessionKey = 'bingo-builder-owner-token';
function getPublisherToken() { return sessionStorage.getItem(publicationSessionKey) || undefined; }
function rememberPublisherToken(token) {
  if (token) sessionStorage.setItem(publicationSessionKey, token);
  else sessionStorage.removeItem(publicationSessionKey);
}
