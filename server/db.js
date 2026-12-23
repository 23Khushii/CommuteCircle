import mongoose from 'mongoose'
const { Schema, model } = mongoose
export const Member = model(
  'Member',
  new Schema({
    email: { type: String, unique: true },
    name: String,
    woman: Boolean,
    community: String,
  }),
)
export const Ride = model(
  'Ride',
  new Schema(
    {
      host: String,
      name: String,
      community: String,
      type: String,
      from: String,
      to: String,
      departure: { type: Date, required: true, validate: date => Number.isFinite(date.getTime()) },
      women: Boolean,
      seats: Number,
      fare: Number,
      meeting: String,
      state: { type: String, default: 'open' },
      requests: [{ _id: false, member: String, name: String, state: String }],
      seed: { type: String, unique: true, sparse: true },
    },
    { optimisticConcurrency: true },
  ),
)
